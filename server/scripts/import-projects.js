// Adds the projects listed in projects.json, using the pictures in client/public/projects.
// No Cloudinary needed. Safe to run twice: projects whose title already exists are skipped.
//   npm run import:projects                      add the projects
//   npm run import:projects -- --remove-samples  also delete the demo "Sample project" entries
const path = require('path');
const fs = require('fs');
const { db, Project, PortfolioItem } = require('../src/models');
const upgrade = require('../src/services/upgrade');
const { saveSettings } = require('../src/services/settings');

const CATEGORIES = ['Babies & Birthdays', 'Graduation & Milestones', 'Portraits', 'Fashion & Beauty', 'Couples & Weddings', 'Prints & Photobooks'];

(async () => {
  const manifest = require('./projects.json');
  const folder = path.join(__dirname, '..', '..', 'client', 'public', 'projects');
  if (!fs.existsSync(folder)) throw new Error(`Cannot find ${folder}. Copy the client folder from the zip first.`);
  await db.sync();
  await upgrade();

  if (process.argv.includes('--remove-samples')) {
    const samples = await Project.findAll({ where: { title: { [db.Sequelize.Op.like]: 'Sample project:%' } } });
    for (const p of samples) { await PortfolioItem.destroy({ where: { ProjectId: p.id } }); await p.destroy(); }
    console.log(`Removed ${samples.length} sample project(s).`);
  }

  let added = 0;
  for (const m of manifest) {
    if (await Project.findOne({ where: { title: m.title } })) { console.log(`Skipped (already there): ${m.title}`); continue; }
    const missing = m.media.filter((x) => !fs.existsSync(path.join(folder, m.folder, x.file)));
    if (missing.length) throw new Error(`Missing pictures in client/public/projects/${m.folder}: ${missing.map((x) => x.file).join(', ')}`);
    await db.transaction(async (transaction) => {
      const project = await Project.create({ title: m.title, category: m.category, description: m.description }, { transaction });
      const items = await PortfolioItem.bulkCreate(m.media.map((x, i) => ({
        ProjectId: project.id, title: m.title, category: m.category, mediaType: 'image', sortOrder: i + 1, featured: x.featured,
        altText: `Photo ${i + 1} from ${m.title}`.slice(0, 300), url: `/projects/${m.folder}/${x.file}`, width: x.width, height: x.height,
      })), { transaction, returning: true });
      await project.update({ coverId: items[0].id }, { transaction });
    });
    added += 1;
    console.log(`Added: ${m.title} (${m.media.length} photos)`);
  }
  await saveSettings({ categories: CATEGORIES });
  console.log(`Done. ${added} project(s) added. Gallery categories set to: ${CATEGORIES.join(', ')}.`);
  await db.close();
})().catch((e) => { console.error(e.message); process.exit(1); });
