import nodemailer from 'nodemailer';

let transporter = null;

function getTransporter() {
    if (transporter) return transporter;

    const host = process.env.SMTP_HOST;
    const port = parseInt(process.env.SMTP_PORT || '587', 10);
    const user = process.env.SMTP_USER;
    const pass = process.env.SMTP_PASS;

    if (!host || !user || !pass) {
        console.warn('[Email] SMTP not configured. Set SMTP_HOST, SMTP_PORT, SMTP_USER, and SMTP_PASS env vars.');
        return null;
    }

    transporter = nodemailer.createTransport({
        host,
        port,
        secure: port === 465,
        auth: { user, pass },
        requireTLS: true,
    });

    return transporter;
}

export function getFromAddress() {
    return process.env.EMAIL_FROM || process.env.SMTP_USER || 'noreply@asceoft.com';
}

export async function sendEmail({ to, subject, html, text, attachments, messageId, replyTo }) {
    const transport = getTransporter();

    if (!transport) {
        console.warn(`[Email] SMTP not configured. Skipping email to ${to}: "${subject}"`);
        return { skipped: true, reason: 'SMTP not configured' };
    }

    try {
        const info = await transport.sendMail({
            from: `"Asceoft Invoicing" <${getFromAddress()}>`,
            to,
            subject,
            html,
            text: text || '',
            attachments: attachments || [],
            ...(messageId ? { messageId } : {}),
            ...(replyTo ? { replyTo } : {})
        });

        console.log(`[Email] Sent "${subject}" to ${to} — messageId=${info.messageId}`);
        return { success: true, messageId: info.messageId };
    } catch (err) {
        console.error(`[Email] Failed to send "${subject}" to ${to}:`, err.message);
        throw err;
    }
}
