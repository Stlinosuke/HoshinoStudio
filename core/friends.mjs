import fs from 'node:fs';
import path from 'node:path';
import { getWorkspacePaths } from './workspace.mjs';

export function listFriends(workspaceDir) {
  const { friendsFile } = getWorkspacePaths(workspaceDir);
  if (!fs.existsSync(friendsFile)) return [];
  try {
    const data = JSON.parse(fs.readFileSync(friendsFile, 'utf8'));
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

export function addFriend(workspaceDir, { name, url, avatar, description, tag = '' }) {
  const { friendsFile } = getWorkspacePaths(workspaceDir);
  const friends = listFriends(workspaceDir);
  const item = {
    name: String(name || '').trim(),
    url: String(url || '').trim(),
    avatar: String(avatar || '/assets/icon.svg').trim(),
    description: String(description || '').trim(),
    ...(String(tag || '').trim() ? { tag: String(tag).trim() } : {}),
  };
  friends.push(item);
  fs.mkdirSync(path.dirname(friendsFile), { recursive: true });
  fs.writeFileSync(friendsFile, JSON.stringify(friends, null, 2) + '\n', 'utf8');
  return item;
}

export function removeFriend(workspaceDir, index) {
  const { friendsFile } = getWorkspacePaths(workspaceDir);
  const friends = listFriends(workspaceDir);
  if (index < 0 || index >= friends.length) return null;
  const [removed] = friends.splice(index, 1);
  fs.writeFileSync(friendsFile, JSON.stringify(friends, null, 2) + '\n', 'utf8');
  return removed;
}
