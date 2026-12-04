const { Project, PortfolioItem, ProjectRating, ProjectComment } = require('../models');

const mediaOrder = (a, b) => a.sortOrder - b.sortOrder || a.id - b.id;
const average = (ratings) => (ratings.length ? ratings.reduce((s, r) => s + r.rating, 0) / ratings.length : 0);

// One card per project: cover, how much it holds, and how clients rated it.
async function projectCards({ publishedOnly = true } = {}) {
  const [projects, items, ratings, comments] = await Promise.all([
    Project.findAll({ where: publishedOnly ? { published: true } : {}, order: [['shotOn', 'DESC'], ['createdAt', 'DESC']] }),
    PortfolioItem.findAll({ where: publishedOnly ? { published: true } : {}, attributes: { exclude: ['publicId'] } }),
    ProjectRating.findAll({ attributes: ['ProjectId', 'rating'], raw: true }),
    ProjectComment.findAll({ where: { status: 'approved' }, attributes: ['ProjectId'], raw: true }),
  ]);
  const cards = projects.map((p) => {
    const media = items.filter((i) => i.ProjectId === p.id).sort(mediaOrder);
    const cover = media.find((i) => i.id === p.coverId) || media.find((i) => i.mediaType === 'image') || media[0] || null;
    const own = ratings.filter((r) => r.ProjectId === p.id);
    // "NULLS" sort differently between databases, so the date used for ordering is worked out here.
    return {
      ...p.toJSON(), cover,
      photos: media.filter((i) => i.mediaType === 'image').length,
      videos: media.filter((i) => i.mediaType === 'video').length,
      ratingCount: own.length, ratingAverage: average(own),
      commentCount: comments.filter((c) => c.ProjectId === p.id).length,
    };
  });
  const when = (p) => +new Date(p.shotOn || p.createdAt);
  cards.sort((a, b) => when(b) - when(a) || b.id - a.id);
  // Visitors do not see empty projects.
  return publishedOnly ? cards.filter((c) => c.cover) : cards;
}

module.exports = { projectCards, mediaOrder, average };
