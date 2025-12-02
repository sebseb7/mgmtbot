
export const schedule_wakeup_tool = {
    name: "schedule_wakeup",
    description: "Schedule an Assistant wakeup call for the future. This will start a new conversation at the specified time with the provided initial prompt. Use this to remind the user of something or to check in on them later.",
    input_schema: {
        type: "object",
        required: ["when", "initial_prompt"],
        properties: {
            when: {
                type: "string",
                description: "The time when the wakeup should happen. Must be in ISO 8601 format (e.g. 2023-12-31T23:59:59Z). Ensure you calculate the correct date and time based on the current time."
            },
            initial_prompt: {
                type: "string",
                description: "The initial message that will be sent to the model when it wakes up. This should explain to the future model why it was woken up and what it should do. For example: 'This is a scheduled wakeup. You wanted to remind the user to drink water.'"
            }
        },
    },
};

export const list_scheduled_wakeups_tool = {
    name: "list_scheduled_wakeups",
    description: "List all pending scheduled wakeups for the current user. Returns the ID, wakeup time, initial prompt, and creation time for each pending wakeup.",
    input_schema: {
        type: "object",
        properties: {},
    },
};

export const delete_scheduled_wakeup_tool = {
    name: "delete_scheduled_wakeup",
    description: "Delete a scheduled wakeup by its ID. Use this to cancel a reminder.",
    input_schema: {
        type: "object",
        required: ["id"],
        properties: {
            id: {
                type: "integer",
                description: "The ID of the scheduled wakeup to delete."
            }
        },
    },
};

/**
 * Execute schedule wakeup tool call
 * @param {Object} block - The tool_use block from the LLM
 * @param {string} userId - The user ID
 * @param {Function} scheduleWakeupCallback - Callback to schedule the wakeup
 * @param {string} userFirstName - The user's first name
 * @param {string} userLastName - The user's last name
 * @returns {Object} Tool result object
 */
export async function executeScheduleWakeup(block, userId, scheduleWakeupCallback, userFirstName, userLastName) {
    try {
        const when = block.input.when;
        const initialPrompt = block.input.initial_prompt;

        console.log(`Scheduling wakeup for user ${userId} at ${when}`);

        if (scheduleWakeupCallback) {
            await scheduleWakeupCallback(userId, when, initialPrompt, userFirstName, userLastName);
        }

        return {
            type: 'tool_result',
            tool_use_id: block.id,
            content: JSON.stringify({ success: true, message: `Wakeup scheduled for ${when}` }, null, 2)
        };
    } catch (error) {
        return {
            type: 'tool_result',
            tool_use_id: block.id,
            is_error: true,
            content: `Error scheduling wakeup: ${error.message}`
        };
    }
}

/**
 * Execute list scheduled wakeups tool call
 * @param {Object} block - The tool_use block from the LLM
 * @param {string} userId - The user ID
 * @param {Function} getWakeupsCallback - Callback to get wakeups
 * @returns {Object} Tool result object
 */
export async function executeListScheduledWakeups(block, userId, getWakeupsCallback) {
    try {
        console.log(`Listing wakeups for user ${userId}`);

        let wakeups = [];
        if (getWakeupsCallback) {
            wakeups = await getWakeupsCallback(userId);
        }

        return {
            type: 'tool_result',
            tool_use_id: block.id,
            content: JSON.stringify(wakeups, null, 2)
        };
    } catch (error) {
        return {
            type: 'tool_result',
            tool_use_id: block.id,
            is_error: true,
            content: `Error listing wakeups: ${error.message}`
        };
    }
}

/**
 * Execute delete scheduled wakeup tool call
 * @param {Object} block - The tool_use block from the LLM
 * @param {Function} deleteWakeupCallback - Callback to delete wakeup
 * @returns {Object} Tool result object
 */
export async function executeDeleteScheduledWakeup(block, deleteWakeupCallback) {
    try {
        const id = block.input.id;
        console.log(`Deleting wakeup ${id}`);

        if (deleteWakeupCallback) {
            await deleteWakeupCallback(id);
        }

        return {
            type: 'tool_result',
            tool_use_id: block.id,
            content: JSON.stringify({ success: true, message: `Wakeup ${id} deleted` }, null, 2)
        };
    } catch (error) {
        return {
            type: 'tool_result',
            tool_use_id: block.id,
            is_error: true,
            content: `Error deleting wakeup: ${error.message}`
        };
    }
}
