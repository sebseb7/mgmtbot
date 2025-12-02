export const update_todos_tool = {
    name: "update_todos",
    description: "Updates the Todo List / the Plan / task list / progress of the Assistent (these are not the users todos, but ours)",
    input_schema: {
        type: "object",
        required: ["items", "merge"],
        properties: {
            merge: { type: "boolean", description: "If true, the new items will be merged with the existing items, this is for updating some items. If false, the existing items will be replaced/deleted." },
            items: {
                type: "array",
                description: "The items to update in the todolist.",
                items: {
                    type: "object",
                    required: ["index", "name", "isActive", "isDone"],
                    properties: {
                        index: { type: "number", description: "The index of the item in the todolist, starting at 0" },
                        name: { type: "string", description: "The name of the item." },
                        isActive: { type: "boolean", description: "If true, the item is currently ongoing, if false, the item is not ongoing." },
                        isDone: { type: "boolean", description: "If true, the item is done, if false, the item is not done." },
                    },
                },
            },
        },
    },
};

/**
 * Execute update todos tool call
 * @param {Object} block - The tool_use block from the LLM
 * @param {string} userId - The user ID
 * @param {Function} updateTodosCallback - Callback to save the note
 * @returns {Object} Tool result object
 */
export async function executeUpdateTodos(block, userId, conversationId, updateTodosCallback) {
    try {
        const items = block.input.items;
        const merge = block.input.merge;

        // Call the callback to save the note
        let currentTodos = items;
        if (updateTodosCallback) {
            // implemented in updateTodos() in ../database.js
            currentTodos = await updateTodosCallback(userId, conversationId, items, merge);
        }

        return {
            type: 'tool_result',
            tool_use_id: block.id,
            content: JSON.stringify({ success: true, todos: currentTodos }, null, 2)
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