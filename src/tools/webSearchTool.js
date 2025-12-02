import { tavily } from '@tavily/core';

let tavily_client = null;

function getTavilyClient() {
    if (!tavily_client) {
        tavily_client = tavily({ apiKey: process.env.TAVILY_API_KEY });
    }
    return tavily_client;
}

export const web_search_tool = {
    name: "web_search",
    description: "Performs a web search based on the given query. Use it to answer user questions like 'How is the weather in Berlin?'.",
    input_schema: {
        type: "object",
        required: ["query"],
        properties: {
            query: {
                type: "string",
                description: "The search term or phrase to search for on the web.",
            },
        },
    },
};

export const get_url_tool = {
    name: "get_url",
    description: "Download a webpage.",
    input_schema: {
        type: "object",
        required: ["url"],
        properties: {
            url: {
                type: "string",
                description: "The URL of the Webpage",
            },
        },
    },
};

export async function executeWebSearch(block) {
    try {
        const query = block.input.query;
        const client = getTavilyClient();
        const result = await client.search(query, { max_results: 15 });
        return {
            type: 'tool_result',
            tool_use_id: block.id,
            content: JSON.stringify(result)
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

export async function executeGetUrl(block) {
    try {
        const url = block.input.url;
        const client = getTavilyClient();
        const result = await client.extract([url], { extractDepth: "advanced" })
        return {
            type: 'tool_result',
            tool_use_id: block.id,
            content: JSON.stringify(result)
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