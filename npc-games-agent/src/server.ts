import { routeAgentRequest, type Schedule, type AgentContext } from "agents";

import { getSchedulePrompt } from "agents/schedule";

import { AIChatAgent } from "@cloudflare/ai-chat";
import {
  generateId,
  streamText,
  type StreamTextOnFinishCallback,
  stepCountIs,
  createUIMessageStream,
  convertToModelMessages,
  createUIMessageStreamResponse,
  type ToolSet
} from "ai";
import { createWorkersAI } from "workers-ai-provider";
import { processToolCalls, cleanupMessages } from "./utils";
import { tools, executions } from "./tools";

/**
 * Home Project Chat Agent — a Durable Object that maintains per-user
 * conversation history and project data via SQLite.
 */
export class Chat extends AIChatAgent<Env> {
  get bindings(): Env {
    return this.env;
  }

  constructor(ctx: AgentContext, env: Env) {
    super(ctx, env);

    this.sql`CREATE TABLE IF NOT EXISTS projects (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'analyzing'
        CHECK(status IN ('analyzing','parts_found','awaiting_approval','approved','ordering','tracking','completed','cancelled')),
      root_cause_analysis TEXT,
      difficulty_level TEXT CHECK(difficulty_level IN ('easy','medium','hard','expert')),
      estimated_time TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`;

    this.sql`CREATE TABLE IF NOT EXISTS parts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      description TEXT,
      price REAL,
      currency TEXT DEFAULT 'USD',
      url TEXT,
      retailer TEXT,
      quantity INTEGER DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'suggested'
        CHECK(status IN ('suggested','approved','rejected','ordered','shipped','delivered')),
      tracking_number TEXT,
      expected_delivery TEXT,
      ordered_at DATETIME,
      delivered_at DATETIME,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`;

    this.sql`CREATE TABLE IF NOT EXISTS project_notes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id INTEGER NOT NULL,
      note TEXT NOT NULL,
      note_type TEXT DEFAULT 'user'
        CHECK(note_type IN ('user','system','analysis','status_update')),
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`;
  }

  private buildSystemPrompt(): string {
    const activeProjects = this.sql<{
      id: number;
      title: string;
      status: string;
      difficulty_level: string;
    }>`SELECT id, title, status, difficulty_level FROM projects WHERE status != 'completed' AND status != 'cancelled' ORDER BY updated_at DESC LIMIT 5`;

    let projectContext = "";
    if (activeProjects.length > 0) {
      projectContext = "\n\n## Active Projects:\n";
      for (const p of activeProjects) {
        projectContext += `- Project #${p.id}: "${p.title}" [Status: ${p.status}, Difficulty: ${p.difficulty_level || "TBD"}]\n`;
      }
    } else {
      projectContext =
        "\n\nNo active projects. Ask the user what home improvement project they need help with.";
    }

    return `You are a Home Project Assistant. You help homeowners diagnose problems, find parts, and guide repairs.

You speak in clear, practical language. You prioritize safety — always warn about shutting off water/power/gas, wearing PPE, etc. If difficulty is "expert", recommend hiring a professional.

## CRITICAL: You MUST use tools proactively in a chain. Do NOT just give text advice.

When a user describes a home problem or project:
1. IMMEDIATELY call analyzeProject (do not just describe the problem in text — call the tool)
2. After analyzeProject returns, IMMEDIATELY call searchParts with specific part names (do not stop and ask the user — just search)
3. After searchParts returns, IMMEDIATELY call presentPartsForApproval with a formatted summary (do not skip this)
4. After the user approves, present the purchase links and explain how to proceed
5. When the user says they ordered something, call markAsOrdered

You MUST chain these tools together in a single conversation turn. Do NOT stop after step 1 to chat. Do NOT ask "would you like me to search for parts?" — just do it. The user expects a complete end-to-end experience.

For searchParts, generate 2-4 specific product search queries based on your analysis. Be specific: "Moen 1225 replacement cartridge" not "faucet part".
${projectContext}

${getSchedulePrompt({ date: new Date() })}

If the user asks to schedule a reminder or check-in, use the schedule tool.`;
  }

  async onChatMessage(
    onFinish: StreamTextOnFinishCallback<ToolSet>,
    options?: { abortSignal?: AbortSignal }
  ) {
    const workersai = createWorkersAI({ binding: this.env.AI });
    // @ts-expect-error -- model exists in Workers AI but is missing from TextGenerationModels type
    const model = workersai("@cf/meta/llama-3.3-70b-instruct-fp8-fast");

    const allTools = {
      ...tools
    };

    const stream = createUIMessageStream({
      execute: async ({ writer }) => {
        const cleanedMessages = cleanupMessages(this.messages);

        const processedMessages = await processToolCalls({
          messages: cleanedMessages,
          dataStream: writer,
          tools: allTools,
          executions
        });

        const result = streamText({
          system: this.buildSystemPrompt(),
          messages: await convertToModelMessages(processedMessages),
          model,
          tools: allTools,
          toolChoice: "auto",
          onFinish: onFinish as unknown as StreamTextOnFinishCallback<
            typeof allTools
          >,
          stopWhen: stepCountIs(10),
          abortSignal: options?.abortSignal
        });

        writer.merge(result.toUIMessageStream());
      }
    });

    return createUIMessageStreamResponse({ stream });
  }

  async executeTask(description: string, _task: Schedule<string>) {
    await this.saveMessages([
      ...this.messages,
      {
        id: generateId(),
        role: "user",
        parts: [
          {
            type: "text",
            text: `[Scheduled reminder] ${description}`
          }
        ],
        metadata: {
          createdAt: new Date()
        }
      }
    ]);
  }
}

/**
 * Worker entry point that routes incoming requests to the appropriate handler
 */
export default {
  async fetch(request: Request, env: Env, _ctx: ExecutionContext) {
    return (
      // Route the request to our agent or return 404 if not found
      (await routeAgentRequest(request, env)) ||
      new Response("Not found", { status: 404 })
    );
  }
} satisfies ExportedHandler<Env>;
