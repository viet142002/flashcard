export interface Feed { url: string; source: string; topic: string }

const conversation = (slug: string, topic: string): Feed => ({ url: `https://theconversation.com/us/${slug}/articles.atom`, source: 'conversation', topic });
const globalVoices = (slug: string, topic: string): Feed => ({ url: `https://globalvoices.org/-/topics/${slug}/feed/`, source: 'global-voices', topic });

// BBC feeds carry no article text: title, teaser and thumbnail only, read on their site.
const bbc = (slug: string, topic: string): Feed => ({ url: `https://feeds.bbci.co.uk/news/${slug}/rss.xml`, source: 'bbc', topic });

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
  bbc('politics', 'politics'),
  bbc('business', 'finance'),
  bbc('technology', 'tech'),
  bbc('science_and_environment', 'environment'),
  bbc('health', 'health'),
  bbc('education', 'education'),
  bbc('entertainment_and_arts', 'culture'),
  { url: 'https://www.pcgamer.com/rss/', source: 'pcgamer', topic: 'games' },
  { url: 'https://feeds.bbci.co.uk/sport/rss.xml', source: 'bbc', topic: 'sports' }, // ESPN answers 202 and no body to GitHub
];
