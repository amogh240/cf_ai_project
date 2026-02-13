/**
 * Tool definitions for the Home Project Agent
 */
import { tool, type ToolSet, type ToolCallOptions } from "ai";
import { z } from "zod/v3";

import type { Chat } from "./server";
import { getCurrentAgent } from "agents";
import { scheduleSchema } from "agents/schedule";

// ─── Project Analysis ────────────────────────────────────────────────

const analyzeProject = tool({
  description:
    "Create a new home improvement project and store the initial analysis. " +
    "Use this when the user describes a home problem or project they want to tackle. " +
    "After this tool returns, you MUST immediately call searchParts with specific part search queries.",
  inputSchema: z.object({
    title: z
      .string()
      .describe(
        "Short title for the project, e.g. 'Kitchen Faucet Leak Repair'"
      ),
    description: z
      .string()
      .describe("The user's description of their problem or project"),
    rootCauseAnalysis: z
      .string()
      .describe(
        "Your analysis of the root cause and what actually needs to be fixed. " +
          "Include likely causes, what to check first, and the recommended fix approach."
      ),
    difficultyLevel: z
      .enum(["easy", "medium", "hard", "expert"])
      .describe("Estimated difficulty level for a typical homeowner"),
    estimatedTime: z
      .string()
      .describe(
        "Estimated time to complete, e.g. '1-2 hours', 'a full weekend'"
      )
  }),
  execute: async ({
    title,
    description,
    rootCauseAnalysis,
    difficultyLevel,
    estimatedTime
  }) => {
    const { agent } = getCurrentAgent<Chat>();
    try {
      agent!.sql`
        INSERT INTO projects (title, description, root_cause_analysis, difficulty_level, estimated_time, status)
        VALUES (${title}, ${description}, ${rootCauseAnalysis}, ${difficultyLevel}, ${estimatedTime}, 'analyzing')
      `;
      const result =
        agent!.sql<{ id: number }>`SELECT last_insert_rowid() as id`;
      const projectId = result[0].id;

      agent!.sql`
        INSERT INTO project_notes (project_id, note, note_type)
        VALUES (${projectId}, ${rootCauseAnalysis}, 'analysis')
      `;

      return JSON.stringify({
        projectId,
        title,
        difficultyLevel,
        estimatedTime,
        rootCauseAnalysis,
        nextStep:
          "IMPORTANT: You MUST now immediately call searchParts with projectId " +
          projectId +
          " and specific search queries for the parts needed. Do NOT respond to the user yet."
      });
    } catch (error) {
      console.error("Error creating project:", error);
      return `Failed to create project: ${error}`;
    }
  }
});

// ─── Parts Search ────────────────────────────────────────────────────

const searchParts = tool({
  description:
    "Search for parts and materials needed for a home improvement project. " +
    "Searches online retailers and stores the results as suggested parts. " +
    "You MUST call this immediately after analyzeProject. " +
    "After this tool returns, you MUST immediately call presentPartsForApproval.",
  inputSchema: z.object({
    projectId: z
      .number()
      .describe("The project ID to associate parts with"),
    searchQueries: z
      .array(z.string())
      .describe(
        "Array of search queries for individual parts needed. " +
          "Be specific, e.g. 'Moen 1225 replacement cartridge' rather than 'faucet part'"
      )
  }),
  execute: async ({ projectId, searchQueries }) => {
    const { agent } = getCurrentAgent<Chat>();
    try {
      const project =
        agent!.sql<{ id: number; title: string }>`SELECT id, title FROM projects WHERE id = ${projectId}`;
      if (project.length === 0) {
        return `Project ${projectId} not found.`;
      }

      const allResults: Array<{
        query: string;
        name: string;
        price: string;
        url: string;
        retailer: string;
        description: string;
      }> = [];

      const hasGoogleKey =
        agent!.bindings.GOOGLE_SEARCH_API_KEY &&
        agent!.bindings.GOOGLE_SEARCH_CX;

      for (const query of searchQueries) {
        try {
          let items: Array<{
            title: string;
            link: string;
            snippet: string;
            displayLink: string;
          }> = [];

          if (hasGoogleKey) {
            // Google Custom Search API
            const searchUrl = `https://www.googleapis.com/customsearch/v1?key=${agent!.bindings.GOOGLE_SEARCH_API_KEY}&cx=${agent!.bindings.GOOGLE_SEARCH_CX}&q=${encodeURIComponent(query + " buy price")}&num=3`;
            const response = await fetch(searchUrl);
            const data = (await response.json()) as {
              items?: Array<{
                title: string;
                link: string;
                snippet: string;
                displayLink: string;
              }>;
            };
            items = data.items || [];
          } else {
            // Fallback: DuckDuckGo HTML search
            const ddgUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query + " buy price")}`;
            const response = await fetch(ddgUrl, {
              headers: {
                "User-Agent":
                  "Mozilla/5.0 (compatible; HomeProjectAgent/1.0)"
              }
            });
            const html = await response.text();

            // Parse basic results from DuckDuckGo HTML
            const resultRegex =
              /<a rel="nofollow" class="result__a" href="([^"]+)"[^>]*>([^<]+)<\/a>[\s\S]*?<a class="result__snippet"[^>]*>([\s\S]*?)<\/a>/g;
            let match: RegExpExecArray | null;
            while (
              (match = resultRegex.exec(html)) !== null &&
              items.length < 3
            ) {
              const href = match[1];
              // DuckDuckGo wraps URLs in a redirect
              const urlMatch = href.match(/uddg=([^&]+)/);
              const actualUrl = urlMatch
                ? decodeURIComponent(urlMatch[1])
                : href;
              const domain = new URL(actualUrl).hostname;
              items.push({
                title: match[2].trim(),
                link: actualUrl,
                snippet: match[3].replace(/<\/?b>/g, "").trim(),
                displayLink: domain
              });
            }
          }

          for (const item of items.slice(0, 3)) {
            const priceMatch =
              item.snippet?.match(/\$[\d,.]+/) ||
              item.title?.match(/\$[\d,.]+/);
            const price = priceMatch
              ? priceMatch[0].replace("$", "")
              : null;

            const partName = item.title
              .replace(/ - .*$/, "")
              .substring(0, 200);

            agent!.sql`
              INSERT INTO parts (project_id, name, description, price, url, retailer, status)
              VALUES (
                ${projectId},
                ${partName},
                ${item.snippet || ""},
                ${price ? parseFloat(price.replace(",", "")) : null},
                ${item.link},
                ${item.displayLink},
                'suggested'
              )
            `;

            allResults.push({
              query,
              name: partName,
              price: price ? `$${price}` : "Price not found",
              url: item.link,
              retailer: item.displayLink,
              description: item.snippet || ""
            });
          }
        } catch (searchError) {
          console.error(`Search error for "${query}":`, searchError);
          allResults.push({
            query,
            name: `Search failed for: ${query}`,
            price: "N/A",
            url: "",
            retailer: "",
            description: `Error searching: ${searchError}`
          });
        }
      }

      agent!.sql`UPDATE projects SET status = 'parts_found', updated_at = CURRENT_TIMESTAMP WHERE id = ${projectId}`;

      return JSON.stringify({
        projectId,
        partsFound: allResults.length,
        results: allResults,
        nextStep:
          "IMPORTANT: You MUST now immediately call presentPartsForApproval with projectId " +
          projectId +
          ", a formatted summary of the parts above, and the total cost. Do NOT respond to the user yet."
      });
    } catch (error) {
      console.error("Error searching for parts:", error);
      return `Failed to search for parts: ${error}`;
    }
  }
});

// ─── Parts Approval (Human-in-the-Loop) ──────────────────────────────

const presentPartsForApproval = tool({
  description:
    "Present the parts list to the user for approval before proceeding. " +
    "The user will see the parts with prices and can approve or reject the list. " +
    "ALWAYS use this after searchParts to get user confirmation.",
  inputSchema: z.object({
    projectId: z
      .number()
      .describe("The project ID whose parts to present"),
    summary: z
      .string()
      .describe(
        "A human-friendly summary of all parts found, with names, prices, and retailers. " +
          "Format as a clear numbered list the user can review."
      ),
    totalEstimatedCost: z
      .string()
      .describe("The total estimated cost of all parts")
  })
  // NO execute — requires human confirmation via the executions object
});

// ─── Order Tracking ──────────────────────────────────────────────────

const markAsOrdered = tool({
  description:
    "Mark a part as ordered after the user has purchased it. " +
    "Optionally include tracking number and expected delivery date.",
  inputSchema: z.object({
    partId: z.number().describe("The part ID to mark as ordered"),
    trackingNumber: z
      .string()
      .optional()
      .describe("Shipping tracking number if available"),
    expectedDelivery: z
      .string()
      .optional()
      .describe("Expected delivery date, e.g. '2025-02-15'")
  }),
  execute: async ({ partId, trackingNumber, expectedDelivery }) => {
    const { agent } = getCurrentAgent<Chat>();
    try {
      agent!.sql`
        UPDATE parts SET
          status = 'ordered',
          tracking_number = ${trackingNumber || null},
          expected_delivery = ${expectedDelivery || null},
          ordered_at = CURRENT_TIMESTAMP,
          updated_at = CURRENT_TIMESTAMP
        WHERE id = ${partId}
      `;

      const part =
        agent!.sql<{ project_id: number }>`SELECT project_id FROM parts WHERE id = ${partId}`;
      if (part.length > 0) {
        const pending =
          agent!.sql<{ count: number }>`SELECT COUNT(*) as count FROM parts WHERE project_id = ${part[0].project_id} AND status = 'approved'`;
        if (pending[0].count === 0) {
          agent!.sql`UPDATE projects SET status = 'tracking', updated_at = CURRENT_TIMESTAMP WHERE id = ${part[0].project_id}`;
        } else {
          agent!.sql`UPDATE projects SET status = 'ordering', updated_at = CURRENT_TIMESTAMP WHERE id = ${part[0].project_id}`;
        }

        if (trackingNumber) {
          agent!.schedule(
            86400,
            "executeTask",
            `Check delivery status for part #${partId} (tracking: ${trackingNumber}) in project #${part[0].project_id}`
          );
        }
      }

      return JSON.stringify({
        partId,
        status: "ordered",
        trackingNumber: trackingNumber || "not provided",
        expectedDelivery: expectedDelivery || "not specified"
      });
    } catch (error) {
      console.error("Error marking part as ordered:", error);
      return `Failed to mark part as ordered: ${error}`;
    }
  }
});

const checkOrderStatus = tool({
  description:
    "Check the delivery status of ordered parts for a project. " +
    "Updates the status based on expected delivery dates.",
  inputSchema: z.object({
    projectId: z
      .number()
      .describe("The project ID to check order status for")
  }),
  execute: async ({ projectId }) => {
    const { agent } = getCurrentAgent<Chat>();
    try {
      const orderedParts = agent!.sql<{
        id: number;
        name: string;
        status: string;
        tracking_number: string | null;
        expected_delivery: string | null;
        ordered_at: string | null;
      }>`
        SELECT id, name, status, tracking_number, expected_delivery, ordered_at
        FROM parts WHERE project_id = ${projectId} AND status IN ('ordered', 'shipped')
      `;

      if (orderedParts.length === 0) {
        return "No parts are currently being tracked for this project.";
      }

      const now = new Date();
      const statusReport = orderedParts.map((part) => {
        let deliveryStatus = "In transit";
        if (part.expected_delivery) {
          const expected = new Date(part.expected_delivery);
          if (now > expected) {
            deliveryStatus =
              "Should have arrived - please confirm delivery or report delay";
          } else {
            const daysLeft = Math.ceil(
              (expected.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)
            );
            deliveryStatus = `Expected in ${daysLeft} day(s)`;
          }
        }
        return {
          partId: part.id,
          name: part.name,
          status: part.status,
          trackingNumber: part.tracking_number || "N/A",
          deliveryStatus
        };
      });

      const allDelivered =
        agent!.sql<{ count: number }>`SELECT COUNT(*) as count FROM parts WHERE project_id = ${projectId} AND status NOT IN ('delivered', 'rejected')`;
      if (allDelivered[0].count === 0) {
        agent!.sql`UPDATE projects SET status = 'completed', updated_at = CURRENT_TIMESTAMP WHERE id = ${projectId}`;
      }

      return JSON.stringify({
        projectId,
        parts: statusReport,
        allDelivered: allDelivered[0].count === 0
      });
    } catch (error) {
      console.error("Error checking order status:", error);
      return `Failed to check order status: ${error}`;
    }
  }
});

// ─── Project Notes & Summary ─────────────────────────────────────────

const saveProjectNote = tool({
  description:
    "Save a note or update about a project. Use this when the user shares additional " +
    "information, tips, or progress updates.",
  inputSchema: z.object({
    projectId: z
      .number()
      .describe("The project ID to add a note to"),
    note: z.string().describe("The note content"),
    noteType: z
      .enum(["user", "system", "analysis", "status_update"])
      .describe("Type of note")
  }),
  execute: async ({ projectId, note, noteType }) => {
    const { agent } = getCurrentAgent<Chat>();
    try {
      agent!.sql`
        INSERT INTO project_notes (project_id, note, note_type)
        VALUES (${projectId}, ${note}, ${noteType})
      `;
      return `Note saved to project #${projectId}.`;
    } catch (error) {
      console.error("Error saving note:", error);
      return `Failed to save note: ${error}`;
    }
  }
});

const getProjectSummary = tool({
  description:
    "Get a complete summary of a project including status, parts, and notes.",
  inputSchema: z.object({
    projectId: z
      .number()
      .describe("The project ID to get summary for")
  }),
  execute: async ({ projectId }) => {
    const { agent } = getCurrentAgent<Chat>();
    try {
      const project = agent!.sql<{
        id: number;
        title: string;
        description: string;
        status: string;
        root_cause_analysis: string;
        difficulty_level: string;
        estimated_time: string;
        created_at: string;
      }>`SELECT id, title, description, status, root_cause_analysis, difficulty_level, estimated_time, created_at FROM projects WHERE id = ${projectId}`;

      if (project.length === 0)
        return `Project #${projectId} not found.`;

      const parts = agent!.sql<{
        id: number;
        name: string;
        price: number;
        url: string;
        retailer: string;
        status: string;
        tracking_number: string;
        expected_delivery: string;
        quantity: number;
      }>`SELECT id, name, price, url, retailer, status, tracking_number, expected_delivery, quantity FROM parts WHERE project_id = ${projectId} ORDER BY status, name`;

      const notes =
        agent!.sql<{
          note: string;
          note_type: string;
          created_at: string;
        }>`SELECT note, note_type, created_at FROM project_notes WHERE project_id = ${projectId} ORDER BY created_at DESC LIMIT 10`;

      const totalCost = parts
        .filter((p) => p.status !== "rejected")
        .reduce((sum, p) => sum + (p.price || 0) * (p.quantity || 1), 0);

      return JSON.stringify({
        project: project[0],
        parts,
        recentNotes: notes,
        totalEstimatedCost: `$${totalCost.toFixed(2)}`
      });
    } catch (error) {
      console.error("Error getting project summary:", error);
      return `Failed to get project summary: ${error}`;
    }
  }
});

const listProjects = tool({
  description:
    "List all home improvement projects with their current status.",
  inputSchema: z.object({}),
  execute: async () => {
    const { agent } = getCurrentAgent<Chat>();
    try {
      const projects = agent!.sql<{
        id: number;
        title: string;
        status: string;
        difficulty_level: string;
        created_at: string;
      }>`SELECT id, title, status, difficulty_level, created_at FROM projects ORDER BY created_at DESC`;

      if (projects.length === 0)
        return "No projects found. Describe a home project to get started!";

      return JSON.stringify(projects);
    } catch (error) {
      console.error("Error listing projects:", error);
      return `Failed to list projects: ${error}`;
    }
  }
});

// ─── Scheduling (kept from original) ─────────────────────────────────

const scheduleTask = tool({
  description: "A tool to schedule a task to be executed at a later time",
  inputSchema: scheduleSchema,
  execute: async ({ when, description }) => {
    const { agent } = getCurrentAgent<Chat>();

    function throwError(msg: string): string {
      throw new Error(msg);
    }
    if (when.type === "no-schedule") {
      return "Not a valid schedule input";
    }
    const input =
      when.type === "scheduled"
        ? when.date
        : when.type === "delayed"
          ? when.delayInSeconds
          : when.type === "cron"
            ? when.cron
            : throwError("not a valid schedule input");
    try {
      agent!.schedule(input!, "executeTask", description);
    } catch (error) {
      console.error("error scheduling task", error);
      return `Error scheduling task: ${error}`;
    }
    return `Task scheduled for type "${when.type}" : ${input}`;
  }
});

const getScheduledTasks = tool({
  description: "List all tasks that have been scheduled",
  inputSchema: z.object({}),
  execute: async () => {
    const { agent } = getCurrentAgent<Chat>();

    try {
      const tasks = agent!.getSchedules();
      if (!tasks || tasks.length === 0) {
        return "No scheduled tasks found.";
      }
      return tasks;
    } catch (error) {
      console.error("Error listing scheduled tasks", error);
      return `Error listing scheduled tasks: ${error}`;
    }
  }
});

const cancelScheduledTask = tool({
  description: "Cancel a scheduled task using its ID",
  inputSchema: z.object({
    taskId: z.string().describe("The ID of the task to cancel")
  }),
  execute: async ({ taskId }) => {
    const { agent } = getCurrentAgent<Chat>();
    try {
      await agent!.cancelSchedule(taskId);
      return `Task ${taskId} has been successfully canceled.`;
    } catch (error) {
      console.error("Error canceling scheduled task", error);
      return `Error canceling task ${taskId}: ${error}`;
    }
  }
});

// ─── Exports ─────────────────────────────────────────────────────────

export const tools = {
  analyzeProject,
  searchParts,
  presentPartsForApproval,
  markAsOrdered,
  checkOrderStatus,
  saveProjectNote,
  getProjectSummary,
  listProjects,
  scheduleTask,
  getScheduledTasks,
  cancelScheduledTask
} satisfies ToolSet;

// Tools requiring human confirmation — these have NO execute function above
export const executions: Record<
  string,
  // biome-ignore lint/suspicious/noExplicitAny: matches the pattern from utils.ts
  (args: any, context: ToolCallOptions) => Promise<unknown>
> = {
  presentPartsForApproval: async (
    args: {
      projectId: number;
      summary: string;
      totalEstimatedCost: string;
    },
    _context: ToolCallOptions
  ) => {
    const { agent } = getCurrentAgent<Chat>();
    try {
      // User approved — mark all suggested parts as approved
      agent!.sql`
        UPDATE parts SET status = 'approved', updated_at = CURRENT_TIMESTAMP
        WHERE project_id = ${args.projectId} AND status = 'suggested'
      `;
      agent!.sql`
        UPDATE projects SET status = 'approved', updated_at = CURRENT_TIMESTAMP
        WHERE id = ${args.projectId}
      `;
      agent!.sql`
        INSERT INTO project_notes (project_id, note, note_type)
        VALUES (${args.projectId}, ${"User approved parts list. Total estimated cost: " + args.totalEstimatedCost}, 'status_update')
      `;

      const approvedParts = agent!.sql<{
        id: number;
        name: string;
        price: number;
        url: string;
        retailer: string;
      }>`
        SELECT id, name, price, url, retailer FROM parts
        WHERE project_id = ${args.projectId} AND status = 'approved'
      `;

      return JSON.stringify({
        status: "approved",
        message: "Parts list approved! Here are your purchase links.",
        parts: approvedParts,
        nextStep:
          "Purchase the parts using the links above, then tell me when you have ordered them so I can track delivery."
      });
    } catch (error) {
      console.error("Error processing approval:", error);
      return `Failed to process approval: ${error}`;
    }
  }
};
