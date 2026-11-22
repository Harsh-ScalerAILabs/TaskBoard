export const sections = ['Devs', 'QA', 'MultiRL', 'Evals', 'Platform', 'Enterprise Data', 'Coding RL'];
// Admins edit everything; anyone else only the categories they were given edit access to.
export function canEdit(user, member) { return user.role === 'admin' || Boolean(user.editSections?.includes(member.section)); }
export function taskList(value) { return [...new Set(value.split(/[\/\n+]/).map(x => x.trim()).filter(x => x && x !== '-' && x.toLowerCase() !== 'leave'))]; }
export function destination(members, assignments, member, date, value) {
  const tasks = taskList(value).map(x => x.toLowerCase());
  if (!tasks.length) return member.teamId;
  const votes = new Map();
  for (const peer of members) {
    if (peer.id === member.id || peer.section !== member.section) continue;
    if (taskList(assignments[`${peer.id}:${date}`] || '').some(x => tasks.includes(x.toLowerCase()))) votes.set(peer.teamId, (votes.get(peer.teamId) || 0) + 1);
  }
  const ranked = [...votes].sort((a,b) => b[1]-a[1] || a[0]-b[0]);
  if (!ranked.length || (ranked[1] && ranked[0][1] === ranked[1][1])) return member.teamId;
  return ranked[0][0];
}

export function validDay(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0,10) === value;
}
