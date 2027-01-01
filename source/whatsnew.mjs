// What's new: reads news.json for the build script and gives back the piece for the page's <head> and the piece for the end of sw.js.
// The newest version must be the first entry, so no version goes out without somebody deciding what to tell people ("t": [] = nothing worth telling).
import fs from 'node:fs'; import path from 'node:path';
export function whatsNew(dir, build, key, isTest) {
  const rd = f => fs.readFileSync(path.join(dir, f), 'utf8'), news = JSON.parse(rd('news.json')).slice(0, 8);
  if (isTest && news[0].b !== build) news.splice(0, news.length, { b: build, t: ['A made-up line for a test version.'] });   // only itself: a made-up older version must not know the real ones
  if (news[0].b !== build) throw new Error('news.json: add ' + build + ' at the top ("t": [] when there is nothing to tell)');
  for (const n of news) { if (!Array.isArray(n.t) || n.t.length > 3) throw new Error('news.json: 0 to 3 lines for ' + n.b); for (const t of n.t) if (t.length > 110 || /[<>]|\*\//.test(t)) throw new Error('news.json: too long, or < > in: ' + t); }
  const js = rd('whatsnew.js').replace('__NEWS__', () => JSON.stringify(news)).replace('__NEWS_BUILD__', build).replace('__NEWS_KEY__', key), css = rd('whatsnew.css');
  return { js, css, head: '<style>\n' + css + '</style>\n<script>\n' + js + '</script>\n', sw: '\n/*NEWS' + JSON.stringify({ build, news }) + 'NEWS*/\n' };
}
