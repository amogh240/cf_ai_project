Something of note: This is not a prompt, but something I find effective when coding with AI tools such as 
Claude Code is that when I think of a question/prompt, I type that question into a third-party LLM and ask that LLM
to make the prompt LLM friendly, and then I take what it generates and use that as a prompt to use within Claude Code/Cursor/Copilot.

Prompts used during development of the Home Project Assistant, mainly  with Claude for code assistance.

I have a Cloudflare Workers agent starter project that uses Durable Objects and the Vercel AI SDK. Walk me through how `server.ts` and `tools.ts` work together — especially how tools get registered, how the agentic loop processes tool calls, and how the human-in-the-loop confirmation pattern works with the `executions` object.

I need to track home improvement projects with status progression, a parts list per project with individual item statuses and tracking info, and an activity log. What would be a database schema look like for this? Keep in mind this runs inside a Cloudflare Durable Object.

 How can I search for real product listings and prices within a Cloudflare Worker? I need web scraping since there are no CORS restrictions. what's the best approach for parsing results and extracting prices from snippets?

My agent calls `analyzeProject` successfully but then stops and renders the result to the user instead of continuing to call `searchParts`. The `streamText` config has `stopWhen: stepCountIs(10)` which should allow multi-step execution. The tool result even includes a `nextStep` field telling the model to continue. What's causing the loop to stop after the first tool call? Is it the model? 

The `ToolInvocationCard` component shows all tool results as simple JSON. I want each tool type to have its own friendly rendering — for example, `searchParts` results should show product cards with name, price, retailer, and a link button, while `analyzeProject` should show a difficulty badge and the analysis as readable text. What's a clean pattern for this in React without making the component too complex?

 My LLM agent stops after the first tool call and summarize instead of chaining to the next tool. How should I structure the system prompt to make the model reliably execute a multi-step workflow in a single turn without stopping to ask the user between steps?
