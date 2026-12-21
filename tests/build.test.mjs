import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const outputDir = '.vercel/output';
const staticDir = `${outputDir}/static`;
const routes = {
  home: `${staticDir}/index.html`,
  about: `${staticDir}/about/index.html`,
  services: `${staticDir}/services/index.html`,
  contact: `${staticDir}/contact/index.html`,
  news: `${staticDir}/news/index.html`,
};

const read = (name) => readFileSync(routes[name], 'utf8');
const textOf = (html) =>
  html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#39;|’/g, '’')
    .replace(/\s+/g, ' ');

test('Vercel routes contact API requests to a packaged function', () => {
  const manifest = JSON.parse(readFileSync(`${outputDir}/config.json`, 'utf8'));
  const route = manifest.routes.find(({ src }) => src && new RegExp(src).test('/api/contact'));
  assert.ok(route?.dest, 'contact API has no function route');
  const functionDir = `${outputDir}/functions/${route.dest}.func`;
  const { handler } = JSON.parse(readFileSync(`${functionDir}/.vc-config.json`, 'utf8'));
  assert.ok(existsSync(`${functionDir}/${handler}`), 'contact function entry is missing');
});

test('all five routes build and expose an h1 and unique title', () => {
  const titles = new Set();
  for (const [name, file] of Object.entries(routes)) {
    assert.ok(existsSync(file), `${name} route missing at ${file}`);
    const html = read(name);
    assert.match(html, /<h1[\s>]/, `${name} route has no h1`);
    const title = html.match(/<title>([^<]+)<\/title>/)?.[1];
    assert.ok(title, `${name} route has no title`);
    assert.ok(!titles.has(title), `${name} route has a duplicate title`);
    titles.add(title);
  }
});

test('header marks the matching route as current', () => {
  const expected = {
    home: 'href="/" aria-current="page"',
    about: 'href="/about/" aria-current="page"',
    services: 'href="/services/" aria-current="page"',
    contact: 'href="/contact/" aria-current="page"',
    news: 'href="/news/" aria-current="page"',
  };
  for (const [name, marker] of Object.entries(expected)) {
    const html = read(name);
    assert.ok(html.includes(marker), `${name} route missing current nav marker`);
    const currentCount = (html.match(/aria-current="page"/g) ?? []).length;
    assert.equal(currentCount, 1, `${name} route should have exactly one current nav item`);
  }
});

test('about route preserves approved copy and images', () => {
  const html = read('about');
  const text = textOf(html);
  for (const phrase of [
    'Industry Leader',
    'Our Story',
    'Our Commitment',
    'Our Philosophy',
    'Our Vision',
    'Our Mission',
    'Our Approach',
    'Tailored Design',
    'Expert Installation',
    'Ongoing Support',
    'Innovative Solutions',
    'Sustainable Systems',
    'Our Core Values',
    'Integrity',
    'Excellence',
    'Professionalism',
    'Get in Touch Today',
  ]) {
    assert.ok(text.includes(phrase), `about missing copy: ${phrase}`);
  }
  assert.equal((html.match(/<img /g) ?? []).length >= 5, true, 'about missing images');
});

test('services route preserves all services, bullets and quote', () => {
  const html = read('services');
  const text = textOf(html);
  for (const phrase of [
    'Our Services',
    'Main Services',
    'Mechanical Services',
    'Electrical Services',
    'Plumbing Services',
    'Fire Protection Services',
    'Design, installation, and maintenance of HVAC systems.',
    'Expertise in ventilation solutions for optimal indoor air quality.',
    'Specialized in boiler and chiller plant design and installation.',
    'Energy-efficient refrigeration systems tailored to client needs.',
    'Comprehensive approach to energy management and conservation.',
    'Design and installation of lighting systems for various applications.',
    'Expertise in power distribution systems, including medium and low voltage.',
    'Installation and maintenance of emergency power solutions (backup generators, UPS systems).',
    'Specialized in fire alarm and detection systems for enhanced safety.',
    'Design and installation of security and access control systems.',
    'Design and installation of efficient water supply and drainage systems.',
    'Expertise in sanitary drainage systems for optimal wastewater management.',
    'Specialized in stormwater management solutions to prevent flooding.',
    'Installation and maintenance of firefighting systems for enhanced safety.',
    'Design and installation of rainwater harvesting systems for sustainability.',
    'Design and installation of fire sprinkler systems for fire suppression.',
    'Expertise in fire suppression systems, including gas suppression solutions.',
    'Installation and maintenance of fire alarm and detection systems.',
    'Specialized in fire pump installation to ensure adequate water supply.',
    'Comprehensive emergency evacuation planning and training services.',
    'Mohammed Al-Jabri',
    'Why Choose Us?',
    'Innovative Solutions',
    'Proven Track Record',
  ]) {
    assert.ok(text.includes(phrase), `services missing copy: ${phrase}`);
  }
  assert.equal((html.match(/Get Started/g) ?? []).length, 4, 'expected four Get Started links');
  assert.ok(html.includes('href="/contact/"'), 'services missing /contact/ CTA');
  assert.ok(!html.includes('href="contact/"'), 'services has relative CTA link');
});

test('contact route is honest about mailto fallback and uses real contact details', () => {
  const html = read('contact');
  const text = textOf(html);
  for (const phrase of [
    'Get in Touch',
    'Contact Us for MEP Solutions and Services',
    'P.O. Box 1805, 60 Makkah St., Doha, Qatar',
    'Telephone: +974 44866766',
    'mobile: +974 31578465',
    'info@sendianmep.com',
    'Full Name',
    'Email',
    'Message',
    'Send Message',
    'not connected to a server',
    'opens your email app',
  ]) {
    assert.ok(text.includes(phrase), `contact missing: ${phrase}`);
  }
  assert.ok(html.includes('href="https://instagram.com/sendianmep"'), 'contact missing Instagram link');
  assert.ok(html.includes('href="https://www.facebook.com/61560201113147/"'), 'contact missing Facebook link');
  assert.ok(html.includes('action="mailto:info@sendianmep.com"'), 'contact missing mailto fallback action');
  assert.ok(!html.includes('submitted successfully'), 'contact must not fake successful submission');
  assert.ok(!html.includes('maps.google.com'), 'contact must not include demo map');
  assert.ok(!html.includes('recaptcha'), 'contact must not include unverified WP backend');
});

test('news route renders articles or an honest empty/unavailable state', () => {
  const html = read('news');
  const text = textOf(html);
  assert.ok(text.includes('News'));
  assert.ok(text.includes('No news posts yet') || text.includes('News is currently unavailable') || html.includes('class="news-card"'));
});

test('inner-page closing CTAs do not depend on page-specific reveal scripts', () => {
  for (const name of ['about', 'services', 'contact']) {
    const html = read(name);
    assert.match(html, /class="container cta-inner"(?![^>]*data-reveal)/, `${name} CTA depends on reveal`);
  }
});

test('shared navigation and footer links point to built routes', () => {
  for (const name of Object.keys(routes)) {
    const html = read(name);
    const hrefs = [...html.matchAll(/href="(\/[^"#?]*)/g)].map((m) => m[1]);
    for (const href of hrefs) {
      if (href.startsWith('/_astro/') || href === '/favicon.png') {
        const file = `${staticDir}${href}`;
        assert.ok(existsSync(file), `${name} broken asset link ${href}`);
        continue;
      }
      const target = `${staticDir}${href.replace(/\/$/, '')}/index.html`;
      assert.ok(existsSync(target), `${name} broken internal link ${href}`);
    }
    assert.ok(!html.includes('href="contact/"'), `${name} still has relative contact link`);
  }
});
