// Splits WA_CHAT_ID into one item per recipient, so one alarm reaches every group and number.
// WA_CHAT_ID accepts several ids separated by commas, e.g. "120363xxxx@g.us, 6281234567890@c.us, 081298765432".
// An id without a suffix is recognised: group ids ("120363…", 18 digits, or old "62…-<timestamp>") get @g.us;
// a phone number (at most 15 digits, E.164) gets @c.us, with a leading 0 replaced by the Indonesian code 62.
function toChatId(target) {
  if (target.includes('@')) return target;
  if (/^\d+-\d+$/.test(target)) return `${target}@g.us`;
  const digits = target.replace(/\D/g, '').replace(/^0/, '62');
  if (!digits) return '';
  return digits.length > 15 ? `${digits}@g.us` : `${digits}@c.us`;
}

return $input.all().flatMap((item) => {
  // Brackets and quotes are ignored, so "[a@c.us, b@g.us]" or '"a@c.us"' still work.
  const targets = [...new Set(String(item.json.whatsapp_chat_id || '').replace(/[[\]"']/g, '').split(/[,;\s]+/).map((target) => toChatId(target.trim())).filter(Boolean))];
  return targets.map((chatId) => ({ json: { ...item.json, whatsapp_chat_id: chatId } }));
});
