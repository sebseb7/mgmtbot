/**
 * SQL Query Tool
 * Provides database access functionality for the LLM
 */

export const sql_query_tool = {
    name: "sql_query",
    description: "Database Access to a persistent per Telegram User sqllite database.",
    input_schema: {
        type: "object",
        required: ["query", "use_exec"],
        properties: {
            query: {
                type: "string",
                description: "The SQL query to execute"
            },
            use_exec: {
                type: "boolean",
                description: "Set to true to use db.exec() which supports multiple SQL statements separated by semicolons (e.g., multiple CREATE TABLE, INSERT, etc.). Set to false (default) to use db.run() which executes a single statement and returns detailed results (lastID, changes). Use exec for batch operations, use run for single statements where you need the result metadata.",
                default: false
            }
        },
    },
};

/**
 * Execute SQL query tool call
 * @param {Object} block - The tool_use block from the LLM
 * @param {Object} sqliteWrapper - The SQLite wrapper instance
 * @returns {Object} Tool result object
 */
export async function executeSqlQuery(block, sqliteWrapper) {
    try {
        const query = block.input.query;
        const useExec = block.input.use_exec || false;
        console.log('Executing SQL:', query);
        console.log('Using exec:', useExec);

        let result;

        // Check if it's a SELECT query
        if (query.trim().toLowerCase().startsWith('select')) {
            result = await sqliteWrapper.all(query);
        } else if (useExec) {
            // Use exec() for multiple statements
            await sqliteWrapper.exec(query);
            result = { success: true, message: 'Query executed successfully with exec()' };
        } else {
            // Use run() for single statement with detailed results
            result = await sqliteWrapper.run(query);
        }

        return {
            type: 'tool_result',
            tool_use_id: block.id,
            content: JSON.stringify(result, null, 2)
        };
    } catch (error) {
        return {
            type: 'tool_result',
            tool_use_id: block.id,
            is_error: true,
            content: `Error executing query: ${error.message}`
        };
    }
}
