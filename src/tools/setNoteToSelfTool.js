/**
 * Set Note to Self Tool
 * Allows the LLM to persist notes across conversations
 */

export const set_note_to_self_tool = {
    name: "set_note_to_self",
    description: `Set a note to yourself / user rules that will persist across conversations. 
    Use this to remember important context, user preferences, or ongoing tasks.
    Remember that this will overwrite the current note.
    You have to merge the information when you need to preserve parts of the current note to self.
    This will be shown to you at the start of every conversation.
    This and the sqlite database is the only data you can persist between conversations,
    be careful not to loose important information when setting the note.`,
    input_schema: {
        type: "object",
        required: ["note"],
        properties: {
            note: {
                type: "string",
                description: "The note content to save."
            }
        },
    },
};

/**
 * Execute set note to self tool call
 * @param {Object} block - The tool_use block from the LLM
 * @param {string} userId - The user ID
 * @param {Function} setUserNoteCallback - Callback to save the note
 * @returns {Object} Tool result object
 */
export async function executeSetNoteToSelf(block, userId, setUserNoteCallback) {
    try {
        const note = block.input.note;
        console.log('Setting note to self:', note);

        // Call the callback to save the note
        if (setUserNoteCallback) {
            // implemented in setUserNote() in ../database.js
            await setUserNoteCallback(userId, note);
        }

        return {
            type: 'tool_result',
            tool_use_id: block.id,
            content: JSON.stringify({ success: true, message: 'Note saved successfully' }, null, 2)
        };
    } catch (error) {
        return {
            type: 'tool_result',
            tool_use_id: block.id,
            is_error: true,
            content: `Error saving note: ${error.message}`
        };
    }
}
