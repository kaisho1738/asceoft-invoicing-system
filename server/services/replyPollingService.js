import { ImapFlow } from 'imapflow';
import { simpleParser } from 'mailparser';
import EmailReplyParser from 'email-reply-parser';
import supabase from '../supabase.js';
import * as invoiceRepo from '../repositories/invoiceRepository.js';
import * as replyRepo from '../repositories/replyRepository.js';
import { saveReplyImages } from './replyAttachmentService.js';

const POLL_INTERVAL_MS = 60 * 1000;
const SNIPPET_MAX_LENGTH = 280;

const emailReplyParser = new EmailReplyParser();

let isPolling = false;

function isImapConfigured() {
    return Boolean(process.env.IMAP_USER && process.env.IMAP_PASS);
}

function getImapConfig() {
    const port = parseInt(process.env.IMAP_PORT || '993', 10);
    return {
        host: process.env.IMAP_HOST || 'imap.gmail.com',
        port,
        secure: port === 993,
        auth: {
            user: process.env.IMAP_USER,
            pass: process.env.IMAP_PASS,
        },
        logger: false,
    };
}

export async function buildMessageIdLookup() {
    const { data, error } = await supabase
        .from('reminders')
        .select('reminder_id, message_id')
        .not('message_id', 'is', null);

    if (error) throw error;

    const lookup = new Map();
    for (const row of data || []) {
        if (row.message_id) lookup.set(String(row.message_id).toLowerCase(), row.reminder_id);
    }
    return lookup;
}

export function extractReplyMessageIds(parsed) {
    const ids = new Set();
    if (parsed.messageId) ids.add(parsed.messageId);
    if (parsed.inReplyTo) ids.add(parsed.inReplyTo);
    if (Array.isArray(parsed.references)) {
        for (const ref of parsed.references) ids.add(ref);
    }
    return [...ids]
        .filter(Boolean)
        .map((id) => String(id).trim().toLowerCase());
}

export function matchReminder(parsed, lookup) {
    const ids = extractReplyMessageIds(parsed);
    for (const id of ids) {
        const reminderId = lookup.get(id);
        if (reminderId) return reminderId;
    }
    return null;
}

const QUOTE_MARKERS = [
    '<div class="gmail_quote"',
    '<blockquote',
    'class="yahoo_quoted',
];

const QUOTE_HEADER_RE = /on\s+\w{3,9},?\s+\d{1,2}[\s\S]{0,80}?wrote:\s*$/im;

function cutBeforeQuote(html) {
    const lower = html.toLowerCase();
    let cut = html.length;
    for (const marker of QUOTE_MARKERS) {
        const idx = lower.indexOf(marker);
        if (idx !== -1 && idx < cut) cut = idx;
    }
    // Fallback for text/textAsHtml: cut at a textual "On ... wrote:" header
    const headerMatch = lower.match(QUOTE_HEADER_RE);
    if (headerMatch && headerMatch.index !== undefined && headerMatch.index < cut) {
        cut = headerMatch.index;
    }
    return html.slice(0, cut);
}

function stripHtmlToText(html) {
    return String(html)
        .replace(/<script[\s\S]*?<\/script>/gi, '')
        .replace(/<style[\s\S]*?<\/style>/gi, '')
        .replace(/<(br|\/p|\/div|\/li|\/tr)>/gi, '\n')
        .replace(/<[^>]+>/g, '')
        .replace(/&nbsp;/gi, ' ')
        .replace(/&amp;/gi, '&')
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>')
        .replace(/&#39;/g, "'")
        .replace(/&quot;/gi, '"')
        .replace(/\s+/g, ' ')
        .trim();
}

function containsQuote(text) {
    return /wrote\s*:/i.test(text) || /^\s*>/m.test(text);
}

/**
 * Extract only the user's actual reply text, stripping quoted/forwarded
 * portions of the original email (e.g. "On ..., ... wrote:" blocks and ">"
 * quoted lines).
 *
 * When the email has an HTML body (typical Gmail), the region above the
 * quoted block is exactly what the client typed, so it is authoritative.
 * An image-only reply (no message) leaves that region empty, so the snippet
 * is empty instead of leaking the quoted original from the plain-text part.
 * Plain-text-only replies fall back to email-reply-parser.
 */
export function extractVisibleReplyText(parsed) {
    if (parsed.html) {
        return stripHtmlToText(cutBeforeQuote(parsed.html));
    }

    const text = parsed.text || '';
    if (text) {
        const visible = emailReplyParser.parseReply(String(text)).trim();
        if (visible && !containsQuote(visible)) return visible;
    }
    return '';
}

function buildSnippet(parsed) {
    const text = extractVisibleReplyText(parsed);
    const cleaned = text.replace(/\s+/g, ' ').trim();
    if (cleaned.length <= SNIPPET_MAX_LENGTH) return cleaned;
    return `${cleaned.slice(0, SNIPPET_MAX_LENGTH)}…`;
}

function getSender(parsed) {
    const from = parsed.from?.value?.[0];
    return {
        from_email: from?.address || parsed.from?.text || null,
        from_name: from?.name || null,
    };
}

async function handleMatchedReply(parsed, reminderId) {
    const { data: reminderData, error: reminderError } = await supabase
        .from('reminders')
        .select('invoice_id')
        .eq('reminder_id', reminderId)
        .single();

    if (reminderError || !reminderData) {
        console.warn(`[ReplyPoller] Reminder ${reminderId} not found; skipping reply.`);
        return;
    }

    const invoice = await invoiceRepo.findById(reminderData.invoice_id);
    if (!invoice) {
        console.warn(`[ReplyPoller] Invoice for reminder ${reminderId} not found; skipping reply.`);
        return;
    }

    const sender = getSender(parsed);
    const reply = await replyRepo.create({
        reminder_id: reminderId,
        company_id: invoice.company_id,
        email_message_id: parsed.messageId || null,
        from_email: sender.from_email,
        from_name: sender.from_name,
        subject: parsed.subject || null,
        snippet: buildSnippet(parsed),
        is_read: false,
    });

    if (reply) {
        console.log(`[ReplyPoller] Stored reply for reminder ${reminderId} from ${reply.from_email || 'unknown'}`);

        try {
            await saveReplyImages({
                companyId: invoice.company_id,
                reminderId,
                replyId: reply.reply_id,
                parsed,
            });
        } catch (imgErr) {
            console.error(`[ReplyPoller] Failed to save reply images for reply ${reply.reply_id}:`, imgErr.message || imgErr);
        }
    } else {
        console.log(`[ReplyPoller] Duplicate reply for reminder ${reminderId}; email_message_id already stored.`);
    }

    if (!invoice.payment_status || invoice.payment_status === 'awaiting') {
        try {
            await invoiceRepo.updatePaymentStatus(invoice.invoice_id, 'pending');
            console.log(`[ReplyPoller] Updated invoice ${invoice.invoice_id} payment_status to 'pending'`);
        } catch (updateErr) {
            console.error(`[ReplyPoller] Failed to update payment_status for invoice ${invoice.invoice_id}:`, updateErr.message || updateErr);
        }
    }
}

export async function pollInbox() {
    if (isPolling) {
        console.log('[ReplyPoller] Previous poll still running; skipping this tick.');
        return;
    }
    if (!isImapConfigured()) {
        console.warn('[ReplyPoller] IMAP not configured. Set IMAP_USER and IMAP_PASS to enable reply detection.');
        return;
    }

    isPolling = true;
    let client;

    try {
        const lookup = await buildMessageIdLookup();
        if (lookup.size === 0) {
            console.log('[ReplyPoller] No tracked reminder Message-IDs yet; nothing to match.');
            return;
        }

        client = new ImapFlow(getImapConfig());
        await client.connect();

        const lock = await client.getMailboxLock('INBOX');
        try {
            const seqs = await client.search({ seen: false });
            if (!seqs || seqs.length === 0) {
                console.log('[ReplyPoller] No unseen messages in INBOX.');
                return;
            }

            let matched = 0;
            for (const seq of seqs) {
                try {
                    const message = await client.fetchOne(seq, { source: true });
                    if (!message || !message.source) continue;

                    const parsed = await simpleParser(message.source);
                    const reminderId = matchReminder(parsed, lookup);

                    if (reminderId) {
                        await handleMatchedReply(parsed, reminderId);
                        matched += 1;
                    }

                    // Mark as seen so it isn't reprocessed next tick
                    await client.messageFlagsAdd(seq, ['\\Seen']);
                } catch (err) {
                    console.error(`[ReplyPoller] Failed to process message ${seq}:`, err.message);
                }
            }

            console.log(`[ReplyPoller] Processed ${seqs.length} unseen message(s); matched ${matched} reminder reply/replies.`);
        } finally {
            lock.release();
        }
    } catch (err) {
        console.error('[ReplyPoller] Poll failed:', err.message);
    } finally {
        if (client) {
            try {
                await client.logout();
            } catch {
                // Ignore logout errors
            }
        }
        isPolling = false;
    }
}

export function startReplyPoller() {
    if (!isImapConfigured()) {
        console.warn('[ReplyPoller] IMAP not configured; reply poller disabled. Set IMAP_USER and IMAP_PASS to enable.');
        return;
    }

    // First run shortly after boot, then on a fixed interval
    setTimeout(() => {
        pollInbox().catch((err) => console.error('[ReplyPoller] Initial poll error:', err.message));
    }, 5000);

    setInterval(() => {
        pollInbox().catch((err) => console.error('[ReplyPoller] Poll error:', err.message));
    }, POLL_INTERVAL_MS);

    console.log(`[ReplyPoller] Reply poller started (every ${POLL_INTERVAL_MS / 1000}s).`);
}
