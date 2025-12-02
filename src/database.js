import sqlite3 from 'sqlite3';
import { open } from 'sqlite';
import fs from 'fs';
import path from 'path';

let db;

export async function initDatabase() {
    db = await open({
        filename: './database.sqlite',
        driver: sqlite3.Database
    });

    await db.exec(`
    CREATE TABLE IF NOT EXISTS conversations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL,
      system_prompt TEXT,
      state TEXT DEFAULT 'active',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      conversation_id INTEGER NOT NULL,
      role TEXT NOT NULL,
      content TEXT,
      tool_calls TEXT,
      tool_call_id TEXT,
      name TEXT,
      timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (conversation_id) REFERENCES conversations(id)
    );

    CREATE TABLE IF NOT EXISTS user_notes (
      telegram_id TEXT PRIMARY KEY,
      llm_note_to_self TEXT
    );

    CREATE TABLE IF NOT EXISTS todos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      conversation_id INTEGER NOT NULL,
      idx INTEGER NOT NULL,
      name TEXT NOT NULL,
      is_active BOOLEAN DEFAULT 0,
      is_done BOOLEAN DEFAULT 0,
      FOREIGN KEY (conversation_id) REFERENCES conversations(id),
      UNIQUE(conversation_id, idx)
    );

    CREATE TABLE IF NOT EXISTS token_usage (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL,
      model TEXT NOT NULL,
      conversation_id INTEGER,
      input_tokens INTEGER DEFAULT 0,
      cache_creation_input_tokens INTEGER DEFAULT 0,
      cache_read_input_tokens INTEGER DEFAULT 0,
      output_tokens INTEGER DEFAULT 0,
      timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (conversation_id) REFERENCES conversations(id)
    );

    CREATE INDEX IF NOT EXISTS idx_token_usage_user_model ON token_usage(user_id, model);
    CREATE INDEX IF NOT EXISTS idx_token_usage_conversation ON token_usage(conversation_id);

    CREATE TABLE IF NOT EXISTS scheduled_wakeups (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL,
      user_first_name TEXT,
      user_last_name TEXT,
      wakeup_time DATETIME NOT NULL,
      initial_prompt TEXT NOT NULL,
      status TEXT DEFAULT 'pending',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);
}

export async function createConversation(userId, systemPrompt) {
    if (!db) throw new Error('Database not initialized');
    const result = await db.run(
        'INSERT INTO conversations (user_id, system_prompt) VALUES (?, ?)',
        [userId, systemPrompt]
    );
    return result.lastID;
}

export async function getLatestConversation(userId) {
    if (!db) throw new Error('Database not initialized');
    return await db.get(
        "SELECT * FROM conversations WHERE user_id = ? AND state = 'active' ORDER BY created_at DESC LIMIT 1",
        [userId]
    );
}

const PRICING = {
    'claude-opus-4-5-20251101': {
        input: 0.005,
        output: 0.025,
        cache_write: 0.00625,
        cache_read: 0.0005
    },
    'claude-haiku-4-5-20251001': {
        input: 0.001,
        output: 0.005,
        cache_write: 0.00125,
        cache_read: 0.0001
    },
    'claude-sonnet-4-5-20250929': {
        input: 0.003,
        output: 0.015,
        cache_write: 0.00375,
        cache_read: 0.0003
    }
};

function calculateCost(usage, model) {
    const prices = PRICING[model];
    if (!prices) {
        console.log("no prices for model " + model);
        return 0;
    }

    const inputCost = (usage.total_input_tokens / 1000) * prices.input;
    const outputCost = (usage.total_output_tokens / 1000) * prices.output;
    const cacheWriteCost = (usage.total_cache_creation_tokens / 1000) * prices.cache_write;
    const cacheReadCost = (usage.total_cache_read_tokens / 1000) * prices.cache_read;

    return inputCost + outputCost + cacheWriteCost + cacheReadCost;
}

export async function getUserCostLast24Hours(userId) {
    if (!db) throw new Error('Database not initialized');

    const records = await db.all(`
        SELECT 
            model,
            input_tokens,
            cache_creation_input_tokens,
            cache_read_input_tokens,
            output_tokens
        FROM token_usage
        WHERE user_id = ? 
        AND timestamp > datetime('now', '-24 hours')
    `, [userId]);

    let totalCost = 0;
    for (const record of records) {
        // Map usage record to the format expected by calculateCost
        const usageForCalc = {
            total_input_tokens: record.input_tokens,
            total_output_tokens: record.output_tokens,
            total_cache_creation_tokens: record.cache_creation_input_tokens,
            total_cache_read_tokens: record.cache_read_input_tokens
        };
        totalCost += calculateCost(usageForCalc, record.model);
    }

    return totalCost;
}

export async function getTokenUsageRecords(conversationId) {
    if (!db) throw new Error('Database not initialized');

    return await db.all(`
        SELECT 
            user_id,
            model,
            input_tokens,
            cache_creation_input_tokens,
            cache_read_input_tokens,
            output_tokens,
            timestamp
        FROM token_usage
        WHERE conversation_id = ?
        ORDER BY timestamp ASC
    `, [conversationId]);
}

export async function concludeConversation(conversationId) {
    if (!db) throw new Error('Database not initialized');

    try {
        // Fetch conversation details to get user_id
        const conversation = await db.get("SELECT * FROM conversations WHERE id = ?", [conversationId]);

        if (conversation) {
            const userId = conversation.user_id;
            const history = await getHistory(conversationId);

            // Format history
            let logContent = `Conversation ID: ${conversationId}\n`;
            logContent += `User ID: ${userId}\n`;
            logContent += `Date: ${new Date().toISOString()}\n`;
            logContent += `System Prompt: ${conversation.system_prompt}\n\n`;
            logContent += '--- TRANSCRIPT ---\n\n';

            history.forEach(msg => {
                const role = msg.role.toUpperCase();
                let content = msg.content;

                if (typeof content !== 'string') {
                    content = JSON.stringify(content, null, 2);
                }

                logContent += `[${role}]: ${content}\n\n`;
            });

            // Calculate and append costs
            const usageRecords = await getTokenUsageRecords(conversationId);
            if (usageRecords && usageRecords.length > 0) {
                logContent += '--- COST ANALYSIS ---\n\n';

                // Table Header
                logContent += `| ${'Model'.padEnd(35)} | ${'Input'.padStart(8)} | ${'Output'.padStart(8)} | ${'Cache W'.padStart(8)} | ${'Cache R'.padStart(8)} | ${'Cost ($)'.padStart(10)} |\n`;
                logContent += `|${'-'.repeat(37)}|${'-'.repeat(10)}|${'-'.repeat(10)}|${'-'.repeat(10)}|${'-'.repeat(10)}|${'-'.repeat(12)}|\n`;

                let totalConversationCost = 0;

                usageRecords.forEach(record => {
                    // Map usage record to the format expected by calculateCost
                    // calculateCost expects keys like total_input_tokens, but our record has input_tokens
                    // Let's create a temporary object for calculation
                    const usageForCalc = {
                        total_input_tokens: record.input_tokens,
                        total_output_tokens: record.output_tokens,
                        total_cache_creation_tokens: record.cache_creation_input_tokens,
                        total_cache_read_tokens: record.cache_read_input_tokens
                    };

                    const cost = calculateCost(usageForCalc, record.model);
                    totalConversationCost += cost;

                    const modelName = record.model.length > 35 ? record.model.substring(0, 32) + '...' : record.model;

                    logContent += `| ${modelName.padEnd(35)} | ${record.input_tokens.toString().padStart(8)} | ${record.output_tokens.toString().padStart(8)} | ${record.cache_creation_input_tokens.toString().padStart(8)} | ${record.cache_read_input_tokens.toString().padStart(8)} | ${cost.toFixed(6).padStart(10)} |\n`;
                });

                logContent += `\nTOTAL CONVERSATION COST: $${totalConversationCost.toFixed(6)}\n`;
            }

            // Create logs directory
            const logDir = path.join('./logs', userId);
            if (!fs.existsSync(logDir)) {
                fs.mkdirSync(logDir, { recursive: true });
            }

            // Generate filename: YYYY-MM-DD_HH-mm-ss.txt
            const now = new Date();
            const filename = now.toISOString()
                .replace(/T/, '_')      // replace T with underscore
                .replace(/\..+/, '')     // delete the dot and everything after
                .replace(/:/g, '-')      // replace colons with dashes
                + '.txt';

            const filePath = path.join(logDir, filename);

            // Write to file
            fs.writeFileSync(filePath, logContent);
            console.log(`Conversation logged to ${filePath}`);
        }
    } catch (error) {
        console.error('Error logging conversation:', error);
        // Don't throw, we still want to conclude the conversation
    }

    await db.run(
        "UPDATE conversations SET state = 'concluded' WHERE id = ?",
        [conversationId]
    );
}

export async function addMessage(conversationId, role, content, toolCalls = null, toolCallId = null, name = null) {
    if (!db) throw new Error('Database not initialized');
    await db.run(
        'INSERT INTO messages (conversation_id, role, content, tool_calls, tool_call_id, name) VALUES (?, ?, ?, ?, ?, ?)',
        [conversationId, role, content, toolCalls ? JSON.stringify(toolCalls) : null, toolCallId, name]
    );
}

export async function getHistory(conversationId) {
    if (!db) throw new Error('Database not initialized');

    const rows = await db.all(
        'SELECT role, content, tool_calls, tool_call_id, name FROM messages WHERE conversation_id = ? ORDER BY timestamp ASC',
        [conversationId]
    );

    const history = [];

    // Add messages
    rows.forEach(row => {
        const msg = { role: row.role };

        // Handle different message types
        if (row.tool_calls) {
            // Assistant message with tool calls - use content array
            msg.content = JSON.parse(row.tool_calls);
        } else if (row.tool_call_id) {
            // Tool result message
            msg.content = [{
                type: 'tool_result',
                tool_use_id: row.tool_call_id,
                content: row.content
            }];
        } else if (row.content) {
            // Regular text message
            msg.content = row.content;
        }

        history.push(msg);
    });

    return history;
}

export async function getUserNote(userId) {
    if (!db) throw new Error('Database not initialized');
    const row = await db.get('SELECT llm_note_to_self FROM user_notes WHERE telegram_id = ?', [userId]);
    return row ? row.llm_note_to_self : null;
}

export async function setUserNote(userId, note) {
    if (!db) throw new Error('Database not initialized');
    await db.run(
        'INSERT OR REPLACE INTO user_notes (telegram_id, llm_note_to_self) VALUES (?, ?)',
        [userId, note]
    );
}

export async function updateTodos(userId, conversationId, items, merge) {
    if (!db) throw new Error('Database not initialized');

    if (merge) {
        // Merge mode: update or insert items by index
        for (const item of items) {
            await db.run(
                `INSERT INTO todos (conversation_id, idx, name, is_active, is_done) 
                 VALUES (?, ?, ?, ?, ?)
                 ON CONFLICT(conversation_id, idx) 
                 DO UPDATE SET 
                   name = excluded.name,
                   is_active = excluded.is_active,
                   is_done = excluded.is_done`,
                [conversationId, item.index, item.name, item.isActive ? 1 : 0, item.isDone ? 1 : 0]
            );
        }
        // Return the full current todo list after merge
        const todos = await db.all(
            'SELECT idx, name, is_active, is_done FROM todos WHERE conversation_id = ? ORDER BY idx ASC',
            [conversationId]
        );
        return todos.map(todo => ({
            index: todo.idx,
            name: todo.name,
            isActive: todo.is_active === 1,
            isDone: todo.is_done === 1
        }));
    } else {
        // Replace mode: delete all existing todos for this conversation and insert new ones
        await db.run('DELETE FROM todos WHERE conversation_id = ?', [conversationId]);

        for (const item of items) {
            await db.run(
                'INSERT INTO todos (conversation_id, idx, name, is_active, is_done) VALUES (?, ?, ?, ?, ?)',
                [conversationId, item.index, item.name, item.isActive ? 1 : 0, item.isDone ? 1 : 0]
            );
        }
        // Return the items that were just inserted (which is the full list)
        return items;
    }
}

export async function getInactiveConversations(minutes) {
    if (!db) throw new Error('Database not initialized');

    return await db.all(`
        SELECT c.id, c.user_id, c.system_prompt, c.created_at, MAX(m.timestamp) as last_activity
        FROM conversations c
        LEFT JOIN messages m ON c.id = m.conversation_id
        WHERE c.state = 'active'
        GROUP BY c.id
        HAVING (last_activity IS NOT NULL AND last_activity < datetime('now', '-' || ? || ' minutes'))
           OR (last_activity IS NULL AND c.created_at < datetime('now', '-' || ? || ' minutes'))
    `, [minutes, minutes]);
}

export async function recordTokenUsage(userId, model, conversationId, usage) {
    if (!db) throw new Error('Database not initialized');

    await db.run(
        `INSERT INTO token_usage 
        (user_id, model, conversation_id, input_tokens, cache_creation_input_tokens, cache_read_input_tokens, output_tokens) 
        VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
            userId,
            model,
            conversationId,
            usage.input_tokens || 0,
            usage.cache_creation_input_tokens || 0,
            usage.cache_read_input_tokens || 0,
            usage.output_tokens || 0
        ]
    );
}

export async function getTokenUsageByUser(userId, model = null) {
    if (!db) throw new Error('Database not initialized');

    let query = `
        SELECT 
            model,
            SUM(input_tokens) as total_input_tokens,
            SUM(cache_creation_input_tokens) as total_cache_creation_tokens,
            SUM(cache_read_input_tokens) as total_cache_read_tokens,
            SUM(output_tokens) as total_output_tokens,
            COUNT(*) as api_calls,
            MIN(timestamp) as first_call,
            MAX(timestamp) as last_call
        FROM token_usage
        WHERE user_id = ?
    `;

    const params = [userId];

    if (model) {
        query += ' AND model = ?';
        params.push(model);
    }

    query += ' GROUP BY model ORDER BY last_call DESC';

    return await db.all(query, params);
}

export async function getTokenUsageByConversation(conversationId) {
    if (!db) throw new Error('Database not initialized');

    return await db.all(`
        SELECT 
            user_id,
            model,
            SUM(input_tokens) as total_input_tokens,
            SUM(cache_creation_input_tokens) as total_cache_creation_tokens,
            SUM(cache_read_input_tokens) as total_cache_read_tokens,
            SUM(output_tokens) as total_output_tokens,
            COUNT(*) as api_calls
        FROM token_usage
        WHERE conversation_id = ?
        GROUP BY user_id, model
    `, [conversationId]);
}

export async function scheduleWakeup(userId, wakeupTime, initialPrompt, userFirstName, userLastName) {
    if (!db) throw new Error('Database not initialized');
    await db.run(
        'INSERT INTO scheduled_wakeups (user_id, wakeup_time, initial_prompt, user_first_name, user_last_name) VALUES (?, ?, ?, ?, ?)',
        [userId, wakeupTime, initialPrompt, userFirstName, userLastName]
    );
}

export async function getDueWakeups() {
    if (!db) throw new Error('Database not initialized');
    return await db.all(
        "SELECT * FROM scheduled_wakeups WHERE datetime(wakeup_time) <= datetime('now') AND status = 'pending'"
    );
}

export async function markWakeupAsProcessed(id) {
    if (!db) throw new Error('Database not initialized');
    await db.run(
        "UPDATE scheduled_wakeups SET status = 'processed' WHERE id = ?",
        [id]
    );
}

export async function getPendingWakeupsByUser(userId) {
    if (!db) throw new Error('Database not initialized');
    return await db.all(
        "SELECT id, wakeup_time, initial_prompt, created_at FROM scheduled_wakeups WHERE user_id = ? AND status = 'pending' ORDER BY wakeup_time ASC",
        [userId]
    );
}

export async function deleteWakeup(id) {
    if (!db) throw new Error('Database not initialized');
    await db.run(
        "DELETE FROM scheduled_wakeups WHERE id = ?",
        [id]
    );
}

