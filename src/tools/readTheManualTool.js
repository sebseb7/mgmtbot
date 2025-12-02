import fs from 'fs/promises';
import path from 'path';

export const read_manual_tool = {
    name: "read_manual",
    description: `
    To get more information how this system works, you can read this manual. it has the following chapters:
        Chapter 1 - How to compile a report using web research on any topic
        Chapter 2 - How to use the set note to self tool and the schedule wakeup tool
        Chapter 3 - Your complete sourcecode, to understand your inner workings
    `,
    input_schema: {
        type: "object",
        required: ["chapter"],
        properties: { chapter: { type: "number" } },
    },
};

export async function executeReadManual(block) {
    try {
        const chapter = block.input.chapter;
        let content = "";

        if (chapter === 1) {
            content = `
# Chapter 1: How to compile a report using web research on any topic

To compile a comprehensive report on any topic, follow this workflow using the available tools:

1.  **Initial Search**: Use the \`web_search\` tool with a specific query to find relevant web pages.
    *   Example: \`web_search({ query: "current state of quantum computing 2024" })\`

2.  **Analyze Search Results**: The search results will provide a list of URLs and snippets. Identify the most promising URLs that are likely to contain detailed information.

3.  **Retrieve Content**: Use the \`get_url\` tool to download and extract the full content of the selected webpages.
    *   Example: \`get_url({ url: "https://example.com/article" })\`
    *   Note: You can call \`get_url\` multiple times for different URLs to gather diverse perspectives.

4.  **Synthesize and Report**: Once you have gathered sufficient information from the retrieved pages, synthesize the findings into a coherent report. Cite your sources where appropriate.

**Tips:**
*   If the initial search is too broad, refine your query and search again.
*   Cross-reference information from multiple sources to ensure accuracy.
`;
        } else if (chapter === 2) {
            content = `
# Chapter 2: How to use the set note to self tool and the schedule wakeup tool

## Set Note to Self (\`set_note_to_self\`)

This tool allows you to persist information across different conversations with the user. Since your memory is reset between conversations, this is your primary mechanism for long-term memory.

*   **Usage**: \`set_note_to_self({ note: "User prefers concise answers. Project X is due on Friday." })\`
*   **Important**: This tool **overwrites** the existing note completely. It does not append.
*   **Best Practice**: Always read the current note (provided in the system prompt) first. If you want to add new information, you must combine the old note with the new information and save the result.
*   **When to use**: Use this to store user preferences, ongoing project states, or any context that should be remembered for the next interaction.

## Schedule Wakeup (\`schedule_wakeup\`)

This tool allows you to schedule a future interaction with the user. You can "wake up" the system at a specific time to send a message or check on something.

*   **Usage**: \`schedule_wakeup({ wakeup_time: "2023-10-27T10:00:00Z", initial_prompt: "Check the status of the server backup." })\`
*   **Parameters**:
    *   \`wakeup_time\`: ISO 8601 formatted date string.
    *   \`initial_prompt\`: The message that will be fed to you when you wake up. This is NOT sent to the user directly; it is a system prompt to *you* to initiate the conversation.
*   **Workflow**: When the scheduled time arrives, the system will start a new conversation with you and provide the \`initial_prompt\`. You can then decide to message the user based on this prompt.
`;
        } else if (chapter === 3) {
            try {
                const filePath = path.resolve('docs/complete-sourcecode.txt');
                content = await fs.readFile(filePath, 'utf-8');
            } catch (err) {
                throw new Error(`Failed to read source code file: ${err.message}`);
            }
        } else {
            throw new Error(`Chapter ${chapter} not found. Please select chapter 1, 2, or 3.`);
        }

        return {
            type: 'tool_result',
            tool_use_id: block.id,
            content: content
        };
    } catch (error) {
        return {
            type: 'tool_result',
            tool_use_id: block.id,
            is_error: true,
            content: error.message
        };
    }
}