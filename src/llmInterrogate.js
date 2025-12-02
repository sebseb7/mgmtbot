import { AnthropicBedrock } from '@anthropic-ai/bedrock-sdk';
import dotenv from 'dotenv';
import { sql_query_tool, executeSqlQuery } from './tools/sqlQueryTool.js';
import { set_note_to_self_tool, executeSetNoteToSelf } from './tools/setNoteToSelfTool.js';
import { update_todos_tool, executeUpdateTodos } from './tools/updateTodosTool.js';
import { schedule_wakeup_tool, executeScheduleWakeup, list_scheduled_wakeups_tool, executeListScheduledWakeups, delete_scheduled_wakeup_tool, executeDeleteScheduledWakeup } from './tools/scheduleWakeupTool.js';
import { web_search_tool, executeWebSearch, get_url_tool, executeGetUrl } from './tools/webSearchTool.js';
import { recordTokenUsage, getUserCostLast24Hours } from './database.js';
import { read_manual_tool, executeReadManual } from './tools/readTheManualTool.js';

dotenv.config();

const anthropic = new AnthropicBedrock({
    awsAccessKey: process.env.AWS_ACCESS_KEY_ID,
    awsSecretKey: process.env.AWS_SECRET_ACCESS_KEY,
    awsRegion: process.env.AWS_REGION || 'us-east-1',
});

export async function getSchemaAsString(sqliteWrapper) {
    const tables = await sqliteWrapper.all(
        "SELECT sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name;"
    );

    return tables.map(t => t.sql).join('\n\n');
}



export async function getChatCompletion(history, systemPrompt, sqliteWrapper, sendMessageCallback, userId, setUserNoteCallback, updateTodosCallback, scheduleWakeupCallback, conversationId = null, getWakeupsCallback = null, deleteWakeupCallback = null, userFirstName = null, userLastName = null) {
    try {
        // global.anthropic.claude-opus-4-5-20251101-v1:0
        // global.anthropic.claude-haiku-4-5-20251001-v1:0
        // global.anthropic.claude-sonnet-4-5-20250929-v1:0
        console.log('messages', JSON.stringify(history, null, 2));

        const addCacheControlToLastMessage = (messages) => {
            const messageCopy = JSON.parse(JSON.stringify(messages));
            const lastMessage = messageCopy[messageCopy.length - 1];

            // Handle both string and array content formats
            if (typeof lastMessage.content === 'string') {
                // Convert string to array format
                lastMessage.content = [
                    {
                        type: "text",
                        text: lastMessage.content,
                        cache_control: { type: "ephemeral" }
                    }
                ];
            } else if (Array.isArray(lastMessage.content) && lastMessage.content.length > 0) {
                // Add cache_control to the last content block
                lastMessage.content[lastMessage.content.length - 1].cache_control = { type: "ephemeral" };
            }

            return messageCopy;
        }

        // Determine model based on 24h cost
        let modelId = 'global.anthropic.claude-haiku-4-5-20251001-v1:0'; // Default fallback
        try {
            const cost24h = await getUserCostLast24Hours(userId);
            console.log(`User ${userId} 24h cost: $${cost24h.toFixed(4)}`);

            if (cost24h < 0.10) {
                modelId = 'global.anthropic.claude-opus-4-5-20251101-v1:0';
            } else if (cost24h < 1.00) {
                modelId = 'global.anthropic.claude-sonnet-4-5-20250929-v1:0';
            } else {
                modelId = 'global.anthropic.claude-haiku-4-5-20251001-v1:0';
            }
            console.log(`Selected model: ${modelId}`);
        } catch (error) {
            console.error('Error determining model based on cost:', error);
            // Fallback to Haiku is already set
        }

        const message = await anthropic.messages.create({
            model: modelId,
            messages: addCacheControlToLastMessage(history),
            max_tokens: 2000,
            system: [{
                type: "text",
                text: systemPrompt
            }],
            tools: [
                sql_query_tool,
                set_note_to_self_tool,
                update_todos_tool,
                schedule_wakeup_tool,
                list_scheduled_wakeups_tool,
                delete_scheduled_wakeup_tool,
                web_search_tool,
                get_url_tool,
                read_manual_tool
            ]
        });
        console.log('message', JSON.stringify(message, null, 2));

        // Record token usage
        if (message.usage) {
            try {
                const model = message.model || process.env.BEDROCK_MODEL_ID || 'unknown';
                await recordTokenUsage(userId, model, conversationId, message.usage);
                console.log(`Token usage recorded: user=${userId}, model=${model}, input=${message.usage.input_tokens}, output=${message.usage.output_tokens}`);
            } catch (error) {
                console.error('Error recording token usage:', error);
                // Don't throw - token tracking failure shouldn't break the main flow
            }
        }

        const assistantContent = [];
        const toolResults = [];

        // Process each content block
        for (const block of message.content) {
            if (block.type === 'text') {
                // Send text message to user
                if (sendMessageCallback && block.text) {
                    await sendMessageCallback(block.text);
                }
                assistantContent.push(block);
            } else if (block.type === 'tool_use') {
                // Execute tool call
                assistantContent.push(block);

                if (block.name === 'sql_query') {
                    const toolResult = await executeSqlQuery(block, sqliteWrapper);
                    toolResults.push(toolResult);
                } else if (block.name === 'set_note_to_self') {
                    const toolResult = await executeSetNoteToSelf(block, userId, setUserNoteCallback);
                    toolResults.push(toolResult);
                } else if (block.name === 'update_todos') {
                    const toolResult = await executeUpdateTodos(block, userId, conversationId, updateTodosCallback);
                    toolResults.push(toolResult);
                } else if (block.name === 'web_search') {
                    const toolResult = await executeWebSearch(block);
                    toolResults.push(toolResult);
                } else if (block.name === 'get_url') {
                    const toolResult = await executeGetUrl(block);
                    toolResults.push(toolResult);
                } else if (block.name === 'read_manual') {
                    const toolResult = await executeReadManual(block);
                    toolResults.push(toolResult);
                } else if (block.name === 'schedule_wakeup') {
                    const toolResult = await executeScheduleWakeup(block, userId, scheduleWakeupCallback, userFirstName, userLastName);
                    toolResults.push(toolResult);
                } else if (block.name === 'list_scheduled_wakeups') {
                    const toolResult = await executeListScheduledWakeups(block, userId, getWakeupsCallback);
                    toolResults.push(toolResult);
                } else if (block.name === 'delete_scheduled_wakeup') {
                    const toolResult = await executeDeleteScheduledWakeup(block, deleteWakeupCallback);
                    toolResults.push(toolResult);
                }
            }
        }

        return {
            content: assistantContent,
            toolResults: toolResults,
            stopReason: message.stop_reason
        };
    } catch (error) {
        console.error('Error calling Anthropic Bedrock:', error);
        throw error;
    }
}
