import { useState } from "react";
import type { ToolUIPart } from "ai";
import {
  WrenchIcon,
  MagnifyingGlassIcon,
  CheckCircleIcon,
  PackageIcon,
  TruckIcon,
  NoteIcon,
  ListBulletsIcon,
  ClockIcon,
  CaretDownIcon,
  ArrowSquareOutIcon,
  SpinnerIcon
} from "@phosphor-icons/react";
import { Button } from "@/components/button/Button";
import { Card } from "@/components/card/Card";
import { APPROVAL } from "@/shared";

interface ToolInvocationCardProps {
  toolUIPart: ToolUIPart;
  toolCallId: string;
  needsConfirmation: boolean;
  onSubmit: ({
    toolCallId,
    result
  }: {
    toolCallId: string;
    result: string;
  }) => void;
  addToolResult: (toolCallId: string, result: string) => void;
}

function tryParseJSON(value: unknown): Record<string, unknown> | null {
  if (typeof value === "string") {
    try {
      return JSON.parse(value);
    } catch {
      return null;
    }
  }
  if (typeof value === "object" && value !== null) {
    return value as Record<string, unknown>;
  }
  return null;
}

function getToolLabel(toolType: string): { label: string; icon: React.ReactNode } {
  const name = toolType.replace("tool-", "");
  switch (name) {
    case "analyzeProject":
      return { label: "Analyzing Project", icon: <WrenchIcon size={16} className="text-[#F48120]" /> };
    case "searchParts":
      return { label: "Searching for Parts", icon: <MagnifyingGlassIcon size={16} className="text-blue-500" /> };
    case "presentPartsForApproval":
      return { label: "Parts List for Approval", icon: <CheckCircleIcon size={16} className="text-green-500" /> };
    case "markAsOrdered":
      return { label: "Marking as Ordered", icon: <PackageIcon size={16} className="text-purple-500" /> };
    case "checkOrderStatus":
      return { label: "Checking Order Status", icon: <TruckIcon size={16} className="text-blue-500" /> };
    case "saveProjectNote":
      return { label: "Saving Note", icon: <NoteIcon size={16} className="text-neutral-500" /> };
    case "getProjectSummary":
      return { label: "Project Summary", icon: <ListBulletsIcon size={16} className="text-neutral-500" /> };
    case "listProjects":
      return { label: "Listing Projects", icon: <ListBulletsIcon size={16} className="text-neutral-500" /> };
    case "scheduleTask":
    case "getScheduledTasks":
    case "cancelScheduledTask":
      return { label: "Scheduling", icon: <ClockIcon size={16} className="text-neutral-500" /> };
    default:
      return { label: name, icon: <WrenchIcon size={16} className="text-[#F48120]" /> };
  }
}

// ─── Friendly renderers for each tool ────────────────────────────────

function AnalyzeProjectResult({ data }: { data: Record<string, unknown> }) {
  const difficulty = data.difficultyLevel as string;
  const difficultyColors: Record<string, string> = {
    easy: "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400",
    medium: "bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-400",
    hard: "bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-400",
    expert: "bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400"
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 flex-wrap">
        <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${difficultyColors[difficulty] || "bg-neutral-200 dark:bg-neutral-700"}`}>
          {difficulty}
        </span>
        <span className="text-xs text-muted-foreground">
          Est. {data.estimatedTime as string}
        </span>
      </div>
      <p className="text-sm leading-relaxed">{data.rootCauseAnalysis as string}</p>
    </div>
  );
}

function SearchPartsResult({ data }: { data: Record<string, unknown> }) {
  const results = data.results as Array<{
    query: string;
    name: string;
    price: string;
    url: string;
    retailer: string;
    description: string;
  }>;

  if (!results || results.length === 0) {
    return <p className="text-sm text-muted-foreground">No parts found.</p>;
  }

  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground">{results.length} result(s) found</p>
      {results.map((item, idx) => (
        <div key={idx} className="border border-neutral-200 dark:border-neutral-700 rounded-lg p-3 space-y-1">
          <div className="flex items-start justify-between gap-2">
            <p className="text-sm font-medium leading-tight">{item.name}</p>
            {item.price && item.price !== "Price not found" && (
              <span className="text-sm font-semibold text-green-600 dark:text-green-400 shrink-0">
                {item.price}
              </span>
            )}
          </div>
          {item.description && (
            <p className="text-xs text-muted-foreground line-clamp-2">{item.description}</p>
          )}
          <div className="flex items-center justify-between">
            <span className="text-xs text-muted-foreground">{item.retailer}</span>
            {item.url && (
              <a
                href={item.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs text-blue-500 hover:text-blue-600 dark:text-blue-400"
              >
                View <ArrowSquareOutIcon size={12} />
              </a>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

function PartsApprovalInput({ data }: { data: Record<string, unknown> }) {
  return (
    <div className="space-y-3">
      <div className="whitespace-pre-wrap text-sm leading-relaxed">{data.summary as string}</div>
      <div className="flex items-center justify-between pt-2 border-t border-neutral-200 dark:border-neutral-700">
        <span className="text-sm font-medium">Total Estimated Cost:</span>
        <span className="text-base font-bold text-green-600 dark:text-green-400">
          {data.totalEstimatedCost as string}
        </span>
      </div>
    </div>
  );
}

function PartsApprovalResult({ data }: { data: Record<string, unknown> }) {
  const parts = data.parts as Array<{
    id: number;
    name: string;
    price: number;
    url: string;
    retailer: string;
  }>;

  return (
    <div className="space-y-2">
      <p className="text-sm font-medium text-green-600 dark:text-green-400">
        Approved! Here are your purchase links:
      </p>
      {parts?.map((part) => (
        <div key={part.id} className="flex items-center justify-between gap-2 py-1">
          <div className="flex-1 min-w-0">
            <p className="text-sm truncate">{part.name}</p>
            <p className="text-xs text-muted-foreground">{part.retailer}</p>
          </div>
          {part.price && (
            <span className="text-sm font-medium shrink-0">${part.price.toFixed(2)}</span>
          )}
          {part.url && (
            <a
              href={part.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-500 hover:text-blue-600 dark:text-blue-400 shrink-0 border border-blue-200 dark:border-blue-800 rounded-md px-2 py-1"
            >
              Buy <ArrowSquareOutIcon size={12} />
            </a>
          )}
        </div>
      ))}
    </div>
  );
}

function OrderStatusResult({ data }: { data: Record<string, unknown> }) {
  const parts = data.parts as Array<{
    partId: number;
    name: string;
    status: string;
    trackingNumber: string;
    deliveryStatus: string;
  }>;

  if (!parts) return <p className="text-sm text-muted-foreground">No tracking info.</p>;

  const statusColors: Record<string, string> = {
    ordered: "text-blue-500",
    shipped: "text-purple-500",
    delivered: "text-green-500"
  };

  return (
    <div className="space-y-2">
      {parts.map((part) => (
        <div key={part.partId} className="border border-neutral-200 dark:border-neutral-700 rounded-lg p-3">
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium">{part.name}</p>
            <span className={`text-xs font-medium ${statusColors[part.status] || "text-neutral-500"}`}>
              {part.status}
            </span>
          </div>
          <p className="text-xs text-muted-foreground mt-1">{part.deliveryStatus}</p>
          {part.trackingNumber !== "N/A" && (
            <p className="text-xs text-muted-foreground">Tracking: {part.trackingNumber}</p>
          )}
        </div>
      ))}
    </div>
  );
}

function ProjectSummaryResult({ data }: { data: Record<string, unknown> }) {
  const project = data.project as Record<string, unknown> | undefined;
  const parts = data.parts as Array<Record<string, unknown>> | undefined;

  if (!project) return <p className="text-sm text-muted-foreground">No project data.</p>;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium">{project.title as string}</p>
        <span className="text-xs px-2 py-0.5 rounded-full bg-neutral-200 dark:bg-neutral-700">
          {project.status as string}
        </span>
      </div>
      {parts && parts.length > 0 && (
        <p className="text-xs text-muted-foreground">{parts.length} part(s) — {data.totalEstimatedCost as string}</p>
      )}
    </div>
  );
}

function MarkOrderedResult({ data }: { data: Record<string, unknown> }) {
  return (
    <div className="flex items-center gap-2">
      <PackageIcon size={16} className="text-purple-500" />
      <span className="text-sm">
        Part #{data.partId as number} marked as ordered
        {data.trackingNumber !== "not provided" && (
          <span className="text-muted-foreground"> — tracking: {data.trackingNumber as string}</span>
        )}
      </span>
    </div>
  );
}

function GenericResult({ output }: { output: unknown }) {
  if (typeof output === "string") {
    return <p className="text-sm">{output}</p>;
  }
  return (
    <pre className="bg-background/80 p-2 rounded-md text-xs overflow-auto whitespace-pre-wrap break-words max-w-[450px]">
      {JSON.stringify(output, null, 2)}
    </pre>
  );
}

// ─── Main component ──────────────────────────────────────────────────

export function ToolInvocationCard({
  toolUIPart,
  toolCallId,
  needsConfirmation,
  onSubmit
}: ToolInvocationCardProps) {
  const [isExpanded, setIsExpanded] = useState(true);
  const toolName = toolUIPart.type.replace("tool-", "");
  const { label, icon } = getToolLabel(toolUIPart.type);
  const isLoading = toolUIPart.state === "input-streaming" || toolUIPart.state === "input-available" && !needsConfirmation && !("output" in toolUIPart);

  // For the approval tool, render a special card
  if (toolName === "presentPartsForApproval") {
    const inputData = tryParseJSON(toolUIPart.input);
    const outputData = toolUIPart.state === "output-available" ? tryParseJSON(toolUIPart.output) : null;

    return (
      <Card className="p-4 my-3 w-full max-w-[500px] rounded-md bg-neutral-100 dark:bg-neutral-900 overflow-hidden">
        <div className="flex items-center gap-2 mb-3">
          {icon}
          <h4 className="font-medium text-sm">{label}</h4>
        </div>

        {inputData && <PartsApprovalInput data={inputData} />}

        {needsConfirmation && toolUIPart.state === "input-available" && (
          <div className="flex gap-2 justify-end mt-4">
            <Button
              variant="primary"
              size="sm"
              onClick={() => onSubmit({ toolCallId, result: APPROVAL.NO })}
            >
              Reject
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => onSubmit({ toolCallId, result: APPROVAL.YES })}
            >
              Approve
            </Button>
          </div>
        )}

        {outputData && <PartsApprovalResult data={outputData} />}
      </Card>
    );
  }

  // For auto-executing tools, render a compact friendly card
  const outputData = toolUIPart.state === "output-available" ? tryParseJSON(toolUIPart.output) : null;

  // Minimal tools that don't need prominent cards
  const isMinimalTool = ["saveProjectNote", "scheduleTask", "getScheduledTasks", "cancelScheduledTask"].includes(toolName);

  if (isMinimalTool) {
    return (
      <div className="flex items-center gap-2 my-2 text-xs text-muted-foreground">
        {icon}
        <span>{label}</span>
        {toolUIPart.state === "output-available" && (
          <span className="text-[#F48120]/70">✓</span>
        )}
      </div>
    );
  }

  return (
    <Card className="p-4 my-3 w-full max-w-[500px] rounded-md bg-neutral-100 dark:bg-neutral-900 overflow-hidden">
      <button
        type="button"
        onClick={() => setIsExpanded(!isExpanded)}
        className="w-full flex items-center gap-2 cursor-pointer"
      >
        {icon}
        <h4 className="font-medium text-sm flex items-center gap-2 flex-1 text-left">
          {label}
          {toolUIPart.state === "output-available" && (
            <span className="text-xs text-[#F48120]/70">✓</span>
          )}
          {isLoading && (
            <SpinnerIcon size={14} className="animate-spin text-muted-foreground" />
          )}
        </h4>
        <CaretDownIcon
          size={16}
          className={`text-muted-foreground transition-transform ${isExpanded ? "rotate-180" : ""}`}
        />
      </button>

      <div
        className={`transition-all duration-200 ${isExpanded ? "max-h-[500px] opacity-100 mt-3" : "max-h-0 opacity-0 overflow-hidden"}`}
      >
        <div className="overflow-y-auto" style={{ maxHeight: isExpanded ? "480px" : "0px" }}>
          {toolUIPart.state === "output-available" && outputData && (
            <>
              {toolName === "analyzeProject" && <AnalyzeProjectResult data={outputData} />}
              {toolName === "searchParts" && <SearchPartsResult data={outputData} />}
              {toolName === "checkOrderStatus" && <OrderStatusResult data={outputData} />}
              {toolName === "getProjectSummary" && <ProjectSummaryResult data={outputData} />}
              {toolName === "markAsOrdered" && <MarkOrderedResult data={outputData} />}
              {toolName === "listProjects" && <GenericResult output={toolUIPart.output} />}
            </>
          )}

          {toolUIPart.state === "output-available" && !outputData && (
            <GenericResult output={toolUIPart.output} />
          )}
        </div>
      </div>
    </Card>
  );
}
