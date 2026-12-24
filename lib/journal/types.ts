export interface Author {
  id: string;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
}
export interface Stats {
  seconds: number;
  sessions: number;
}
export interface Project {
  workProjectId: string | null;
  coverUrl: string | null;
  showTasks: boolean;
  views: number;
  id: string;
  userId: string;
  name: string;
  slug: string;
  imageUrl: string | null;
  description: string;
  content: string;
  status: 'PLANNING' | 'BUILDING' | 'PAUSED' | 'COMPLETED' | 'ARCHIVED';
  visibility: 'PUBLIC' | 'PRIVATE';
  pinned: boolean;
  websiteUrl: string | null;
  githubUrl: string | null;
  startedAt: string;
  completedAt: string | null;
  stats: Stats;
}
export interface PublicProjectListing {
  id: string;
  userId: string;
  name: string;
  slug: string;
  description: string;
  imageUrl: string | null;
  status: Project['status'];
  startedAt: string;
  author: Author;
  stats: {
    pomodoros: number;
    seconds: number;
    totalTasks: number;
    completedTasks: number;
    followers: number;
    streak: number;
    week: { date: string; minutes: number }[];
  };
}
export interface Milestone {
  title: string;
  description: string;
  type: string;
  achievedAt: string;
  focusedSecondsSnapshot: number;
  sessionsSnapshot: number;
  imageUrl: string | null;
}
export interface Post {
  id: string;
  authorId: string;
  projectId: string | null;
  slug: string;
  type: 'UPDATE' | 'MILESTONE' | 'WEEKLY_UPDATE';
  title: string | null;
  content: string;
  images: string[];
  important: boolean;
  visibility: 'PUBLIC' | 'PRIVATE';
  showFocusStats: boolean;
  focusedSecondsSnapshot: number | null;
  sessionsSnapshot: number | null;
  statsFrom: string | null;
  statsTo: string | null;
  publishedAt: string | null;
  editedAt: string | null;
  createdAt: string;
  author: Author;
  project: {
    id: string;
    name: string;
    slug: string;
    imageUrl: string | null;
    visibility: 'PUBLIC' | 'PRIVATE';
  } | null;
  milestone: Milestone | null;
  _count: {
    reactions: number;
    comments: number;
  };
  /** Added by hydratePosts. `liked` is null while a server-rendered page learns who is viewing. */
  quoteId?: string | null;
  quote?: Post | null;
  liked?: boolean | null;
  focusing?: boolean;
}
export interface Comment {
  id: string;
  content: string;
  createdAt: string;
  author: Author;
}
export interface FeedResult {
  items: Post[];
  hasMore: boolean;
  nextCursor: string | null;
}
export interface PageResult<T> {
  items: T[];
  hasMore: boolean;
}
export function duration(seconds: number) {
  const minutes = Math.floor(seconds / 60)
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`
}
/** Compact focus time for posts: `45m`, `3h`, `3h 20m`. */
export function focusTime(seconds: number) {
  const minutes = Math.floor(seconds / 60), hours = Math.floor(minutes / 60)
  return [hours && `${hours.toLocaleString('en-US')}h`, (minutes % 60 || !hours) && `${minutes % 60}m`].filter(Boolean).join(' ')
}
export function profileHref(username: string) {
  return `/@${encodeURIComponent(username)}`
}
export function postHref(post: Pick<Post, 'slug' | 'author'>) {
  return `${profileHref(post.author.username)}/posts/${post.slug}`
}
