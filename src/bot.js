import { Telegraf } from 'telegraf';
import { toFile } from 'openai';
import { addMessage, getHistory, createConversation, getLatestConversation, concludeConversation, getUserNote, setUserNote, updateTodos, getInactiveConversations, scheduleWakeup, getDueWakeups, markWakeupAsProcessed, getPendingWakeupsByUser, deleteWakeup } from './database.js';
import { getChatCompletion, getSchemaAsString } from './llmInterrogate.js';
import { SYSTEM_PROMPT_TEMPLATE } from './config.js';
import { openai } from './openai_client.js';
import { getUserDatabase } from './user_db_manager.js';

export async function setupBot(token, allowedUserIds) {
    const bot = new Telegraf(token);

    // Helper function to update commands for a user
    const updateUserCommands = async (userId) => {
        const note = await getUserNote(userId);
        const commands = [
            { command: 'new', description: 'Start a new conversation' },
            { command: 'showscheduledwakeups', description: 'Show scheduled wakeups' }
        ];

        // Only add /showAiBrain if the user has a note
        if (note && note.trim() !== '') {
            commands.push({ command: 'showaibrain', description: 'Show AI note to self' });
        }

        await bot.telegram.setMyCommands(commands, {
            scope: { type: 'chat', chat_id: userId }
        });
    };

    // Set default commands
    await bot.telegram.setMyCommands([
        { command: 'new', description: 'Start a new conversation' },
        { command: 'showscheduledwakeups', description: 'Show scheduled wakeups' }
    ]);

    // Track which users have had their commands updated this session
    const updatedUsers = new Set();

    // Middleware to check allowed users
    bot.use(async (ctx, next) => {
        const userId = String(ctx.from.id);
        if (allowedUserIds.includes(userId)) {
            // Update commands for this user if not done yet this session
            if (!updatedUsers.has(userId)) {
                await updateUserCommands(userId);
                updatedUsers.add(userId);
            }
            return next();
        } else {
            console.log(`Unauthorized access attempt from: ${userId}`);
            // Optional: Reply to unauthorized user
            await ctx.reply(`Access denied for ${userId}`);
        }
    });

    bot.command('new', async (ctx) => {
        const userId = String(ctx.from.id);
        const conversation = await getLatestConversation(userId);
        if (conversation) {
            await concludeConversation(conversation.id);
            await ctx.reply('Previous conversation concluded. Starting a new one...');
        } else {
            await ctx.reply('Starting a new conversation...');
        }
    });

    // Helper function to escape markdown
    const escapeMarkdown = (text) => {
        return text.replace(/([_*\[\]()~`>#+\-=|{}.!])/g, '\\$1');
    };

    bot.command('showaibrain', async (ctx) => {
        const userId = String(ctx.from.id);
        const note = await getUserNote(userId);

        if (!note || note.trim() === '') {
            await ctx.reply('No AI brain note found.');
        } else {
            await ctx.reply(`🧠 *AI Brain Note:*\n\n${escapeMarkdown(note)}`, { parse_mode: 'MarkdownV2' });
        }
    });

    bot.command('showscheduledwakeups', async (ctx) => {
        const userId = String(ctx.from.id);
        const wakeups = await getPendingWakeupsByUser(userId);

        if (!wakeups || wakeups.length === 0) {
            await ctx.reply('No scheduled wakeups found.');
        } else {
            let message = '⏰ *Scheduled Wakeups:*\n\n';
            wakeups.forEach((wakeup, index) => {
                const wakeupTime = new Date(wakeup.wakeup_time).toLocaleString('de-DE');
                const prompt = wakeup.initial_prompt.length > 100
                    ? wakeup.initial_prompt.substring(0, 97) + '...'
                    : wakeup.initial_prompt;
                message += `${index + 1}\\. *ID:* ${wakeup.id}\n`;
                message += `   *Time:* ${escapeMarkdown(wakeupTime)}\n`;
                message += `   *Prompt:* ${escapeMarkdown(prompt)}\n\n`;
            });
            await ctx.reply(message, { parse_mode: 'MarkdownV2' });
        }
    });

    const processMessage = async (ctx, userId, userMessage) => {
        try {
            // 1. Get or create conversation
            let conversation = await getLatestConversation(userId);
            let conversationId;

            if (!conversation) {
                // Get user's database and schema for system prompt
                const userDb = await getUserDatabase(userId);
                const schema = await getSchemaAsString(userDb);
                const userNote = await getUserNote(userId) || '(keine Notiz gespeichert)';
                const userName = [ctx.from.first_name, ctx.from.last_name].filter(Boolean).join(' ');

                // Get scheduled wakeups
                const wakeups = await getPendingWakeupsByUser(userId);
                let wakeupsText = '';
                if (wakeups && wakeups.length > 0) {
                    wakeupsText = wakeups.map((w, idx) => {
                        const time = new Date(w.wakeup_time).toISOString();
                        return `${idx + 1}. ID ${w.id}: ${time} - "${w.initial_prompt}"`;
                    }).join('\n');
                } else {
                    wakeupsText = '(keine geplanten Wakeups)';
                }

                const systemPrompt = SYSTEM_PROMPT_TEMPLATE
                    .replace('{{SCHEMA}}', schema)
                    .replace('{{NOTE}}', userNote)
                    .replace('{{CURRENT_TIME}}', new Date().toISOString())
                    .replace('{{USER_NAME}}', userName)
                    .replace('{{SCHEDULED_WAKEUPS}}', wakeupsText)
                    .replaceAll('{{INSTITUTION_NAME}}', process.env.INSTITUTION_NAME);
                conversationId = await createConversation(userId, systemPrompt);
                // Fetch the newly created conversation to get the system prompt for this turn
                conversation = await getLatestConversation(userId);

                // Update user commands when starting a new conversation
                await updateUserCommands(userId);
            } else {
                conversationId = conversation.id;
            }

            // 2. Save user message
            await addMessage(conversationId, 'user', userMessage);

            // 3. Get history
            let history = await getHistory(conversationId);

            // 4. Get completion from LLM (may involve multiple turns for tool calls)
            await ctx.sendChatAction('typing');

            const userDb = await getUserDatabase(userId);
            let continueLoop = true;
            while (continueLoop) {
                try {
                    // Wrap setUserNote to update commands after setting note
                    const setUserNoteWithMenuUpdate = async (uid, note) => {
                        await setUserNote(uid, note);
                        await updateUserCommands(uid);
                    };

                    const response = await getChatCompletion(
                        history,
                        conversation.system_prompt,
                        userDb,
                        async (text) => await ctx.reply(text, { parse_mode: 'HTML' }),
                        userId,
                        setUserNoteWithMenuUpdate,
                        updateTodos,
                        scheduleWakeup,
                        conversationId,
                        getPendingWakeupsByUser,
                        deleteWakeup,
                        ctx.from.first_name,
                        ctx.from.last_name
                    );

                    // 5. Save assistant response
                    // Store the content blocks (text and tool_use) as tool_calls in the database
                    const contentText = response.content.find(b => b.type === 'text')?.text || null;
                    await addMessage(conversationId, 'assistant', contentText, response.content);

                    // 6. If there are tool results, add them to history and continue
                    if (response.toolResults && response.toolResults.length > 0) {
                        // Save tool results as user messages
                        for (const toolResult of response.toolResults) {
                            await addMessage(conversationId, 'user', toolResult.content, null, toolResult.tool_use_id, 'tool_result');
                        }

                        // Reload history and continue the loop
                        history = await getHistory(conversationId);
                        await ctx.sendChatAction('typing');
                    } else {
                        // No more tool calls, we're done
                        continueLoop = false;
                    }
                } catch (error) {
                    if (error?.response?.description === 'Bad Request: message is too long' || error?.message?.includes('message is too long')) {
                        console.log('Caught message too long error, asking LLM to retry...');
                        const errorMessage = "System Error: The previous response was too long for Telegram (limit is 4096 characters). Please provide a shorter answer or split it into multiple parts.";

                        // Save error message as user message
                        await addMessage(conversationId, 'user', errorMessage);

                        // Update history
                        history = await getHistory(conversationId);
                        await ctx.sendChatAction('typing');

                        // Continue loop to retry with new history
                        continue;
                    }
                    throw error; // Re-throw if not the specific error
                }
            }
        } catch (error) {
            console.error('Error processing message:', error);
            await ctx.reply('Sorry, something went wrong.');
        }
    };

    bot.on('text', async (ctx) => {
        const userId = String(ctx.from.id);
        const userMessage = `[${new Date().toISOString()}] ${ctx.message.text}`;
        await processMessage(ctx, userId, userMessage);
    });

    bot.on('voice', async (ctx) => {
        const userId = String(ctx.from.id);
        try {
            const fileId = ctx.message.voice.file_id;
            const fileUrl = await ctx.telegram.getFileLink(fileId);

            // Download the file
            const response = await fetch(fileUrl);
            const arrayBuffer = await response.arrayBuffer();
            const buffer = Buffer.from(arrayBuffer);

            // Create a File object for OpenAI
            // We need to give it a name and type
            const file = await toFile(buffer, 'voice_message.ogg', { type: 'audio/ogg' });

            await ctx.sendChatAction('typing');

            const transcription = await openai.audio.transcriptions.create({
                file: file,
                model: "whisper-1",
            });

            const transcribedText = transcription.text;

            // Reply with transcription so user knows what was understood
            await ctx.reply(`🎤 *Transkription:* ${transcribedText}`, { parse_mode: 'Markdown' });

            // Process as text message
            await processMessage(ctx, userId, `[${new Date().toISOString()}] [transcribed from user voice message]: ${transcribedText}`);

        } catch (error) {
            console.error('Error processing voice message:', error);
            await ctx.reply('Sorry, I could not process your voice message.');
        }
    });

    // Periodic check for inactive conversations
    setInterval(async () => {
        try {
            const inactiveConvos = await getInactiveConversations(4);

            // Group by user
            const convosByUser = new Map();
            for (const convo of inactiveConvos) {
                if (!convosByUser.has(convo.user_id)) {
                    convosByUser.set(convo.user_id, []);
                }
                convosByUser.get(convo.user_id).push(convo);
            }

            for (const [userId, convos] of convosByUser) {

                const processConvo = async (convo, shouldSummarize) => {
                    if (shouldSummarize) {
                        console.log(`Processing inactive conversation ${convo.id} for user ${convo.user_id} (with summary)`);

                        const history = await getHistory(convo.id);

                        const cleanupMessage = `Einige Zeit ist vergangen, daher wird die Konversation wird jetzt vom System bereinigt. 
                            Speichere eine Zusammenfassung des Gespräches mit dem set_note_to_self tool, 
                            falls du für das nächste Gespräch mit dem User Notizen behalten willst.
                            Der User wird sich in Zukunft evtl. auf vergangene Gespräche beziehen.
                            Dies ist eine automatisch erstelle Systemnachricht.`;

                        // Save the system-injected user message
                        await addMessage(convo.id, 'user', cleanupMessage);

                        history.push({
                            role: 'user',
                            content: cleanupMessage
                        });

                        const userDb = await getUserDatabase(convo.user_id);

                        // Wrap setUserNote to update commands after setting note
                        const setUserNoteWithMenuUpdate = async (uid, note) => {
                            await setUserNote(uid, note);
                            await updateUserCommands(uid);
                        };

                        const response = await getChatCompletion(
                            history,
                            convo.system_prompt,
                            userDb,
                            () => { },
                            convo.user_id,
                            setUserNoteWithMenuUpdate,
                            updateTodos,
                            scheduleWakeup,
                            convo.id,
                            getPendingWakeupsByUser,
                            deleteWakeup
                        );

                        // Save assistant response
                        const contentText = response.content.find(b => b.type === 'text')?.text || null;
                        await addMessage(convo.id, 'assistant', contentText, response.content);

                        // Save tool results if any
                        if (response.toolResults && response.toolResults.length > 0) {
                            for (const toolResult of response.toolResults) {
                                await addMessage(convo.id, 'user', toolResult.content, null, toolResult.tool_use_id, 'tool_result');
                            }
                        }
                    } else {
                        console.log(`Closing stale conversation ${convo.id} for user ${convo.user_id} (no summary)`);
                    }

                    // Close conversation
                    await concludeConversation(convo.id);
                };

                convos.sort((a, b) => b.created_at.localeCompare(a.created_at));
                const newest = convos[0];
                const others = convos.slice(1);

                // Process newest with summary
                await processConvo(newest, true);

                // Process others without summary
                for (const other of others) {
                    await processConvo(other, false);
                }
            }
        } catch (error) {
            console.error('Error checking inactive conversations:', error);
        }
    }, 60 * 1000); // Check every minute

    // Periodic check for scheduled wakeups
    setInterval(async () => {
        try {
            const wakeups = await getDueWakeups();
            for (const wakeup of wakeups) {
                console.log(`Processing wakeup for user ${wakeup.user_id} at ${wakeup.wakeup_time}`);

                // Mark as processed immediately to avoid double processing
                await markWakeupAsProcessed(wakeup.id);

                // Conclude existing conversation if any
                const activeConvo = await getLatestConversation(wakeup.user_id);
                if (activeConvo) {
                    await concludeConversation(activeConvo.id);
                    await bot.telegram.sendMessage(wakeup.user_id, "--- Starting scheduled conversation ---");
                }

                // Create a fake context to reuse processMessage
                const fakeCtx = {
                    from: {
                        id: wakeup.user_id,
                        first_name: wakeup.user_first_name || '',
                        last_name: wakeup.user_last_name || ''
                    },
                    reply: async (text) => await bot.telegram.sendMessage(wakeup.user_id, text),
                    sendChatAction: async (action) => await bot.telegram.sendChatAction(wakeup.user_id, action)
                };

                // Process the wakeup message
                await processMessage(fakeCtx, wakeup.user_id, `[${new Date().toISOString()}] [scheduled wakeup]: ${wakeup.initial_prompt}`);
            }
        } catch (error) {
            console.error('Error checking scheduled wakeups:', error);
        }
    }, 60 * 1000); // Check every minute

    return bot;
}
