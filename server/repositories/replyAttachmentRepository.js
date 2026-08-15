import supabase from '../supabase.js';

/*
  Raw Supabase queries for the reply_attachments table.
  Called by replyAttachmentService. Returns unformatted data.
*/

export async function createBatch(replyId, attachments) {
  if (!attachments || attachments.length === 0) return [];

  const rows = attachments.map((a) => ({
    reply_id: replyId,
    file_name: a.file_name,
    mime_type: a.mime_type,
    file_url: a.file_url,
    size: a.size,
  }));

  const { data, error } = await supabase
    .from('reply_attachments')
    .insert(rows)
    .select();

  if (error) throw error;
  return data || [];
}

export async function findByReplyIds(replyIds) {
  if (!replyIds || replyIds.length === 0) return [];

  const { data, error } = await supabase
    .from('reply_attachments')
    .select(`
      attachment_id,
      reply_id,
      file_name,
      mime_type,
      file_url,
      size,
      created_at
    `)
    .in('reply_id', replyIds)
    .order('attachment_id', { ascending: true });

  if (error) throw error;
  return data || [];
}

export async function findById(attachmentId) {
  const { data, error } = await supabase
    .from('reply_attachments')
    .select(`
      attachment_id,
      reply_id,
      file_name,
      mime_type,
      file_url,
      size,
      created_at,
      replies (
        reply_id,
        company_id
      )
    `)
    .eq('attachment_id', attachmentId)
    .single();

  if (error) throw error;
  return data;
}

export async function remove(attachmentId) {
  const { error } = await supabase
    .from('reply_attachments')
    .delete()
    .eq('attachment_id', attachmentId);

  if (error) throw error;
  return { attachment_id: attachmentId };
}
