export interface Feed { url: string; source: string; topic: string }

const conversation = (slug: string, topic: string): Feed => ({ url: `https://theconversation.com/us/${slug}/articles.atom`, source: 'conversation', topic });
const globalVoices = (slug: string, topic: string): Feed => ({ url: `https://globalvoices.org/-/topics/${slug}/feed/`, source: 'global-voices', topic });

export const FEEDS: Feed[] = [
  conversation('politics', 'politics'),
  conversation('business', 'finance'),
  conversation('technology', 'tech'),
  conversation('environment', 'environment'),
  conversation('health', 'health'),
  conversation('education', 'education'),
  conversation('arts', 'culture'),
  globalVoices('politics', 'politics'),
  globalVoices('technology', 'tech'),
  globalVoices('environment', 'environment'),
  globalVoices('health', 'health'),
  globalVoices('education', 'education'),
  { url: 'https://www.pcgamer.com/rss/', source: 'pcgamer', topic: 'games' },
  { url: 'https://www.espn.com/espn/rss/news', source: 'espn', topic: 'sports' },
];
