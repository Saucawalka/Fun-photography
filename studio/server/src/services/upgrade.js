// Brings a database made by an earlier version up to date without deleting anything.
// Safe to run on every start: each step does nothing once it has been applied.
const { DataTypes: T } = require('sequelize');
const { db, Project, ProjectComment, PortfolioItem } = require('../models');

async function upgrade() {
  const q = db.getQueryInterface();

  // db.sync() creates new tables but never adds columns to existing ones.
  const columns = await q.describeTable(PortfolioItem.getTableName());
  if (!columns.ProjectId) {
    await q.addColumn(PortfolioItem.getTableName(), 'ProjectId', {
      type: T.INTEGER, allowNull: true,
      references: { model: Project.getTableName(), key: 'id' }, onDelete: 'CASCADE', onUpdate: 'CASCADE',
    });
  }

  // Each photo or video that has no project becomes its own project, keeping its comments.
  const tables = (await q.showAllTables()).map((t) => (typeof t === 'string' ? t : t.tableName));
  const orphans = await PortfolioItem.findAll({ where: { ProjectId: null }, order: [['sortOrder', 'ASC'], ['id', 'ASC']] });
  if (!orphans.length) return 0;
  await db.transaction(async (transaction) => {
    for (const item of orphans) {
      const project = await Project.create({
        title: item.title, description: item.description, category: item.category,
        published: item.published, coverId: item.id, createdAt: item.createdAt,
      }, { transaction });
      await item.update({ ProjectId: project.id }, { transaction });
      if (tables.includes('Comments')) {
        const [old] = await db.query(
          `SELECT * FROM ${q.quoteIdentifier('Comments')} WHERE ${q.quoteIdentifier('PortfolioItemId')} = :id`,
          { replacements: { id: item.id }, transaction },
        );
        for (const c of old) {
          await ProjectComment.create({
            body: c.body, status: c.status, editedByStudio: Boolean(c.editedByStudio),
            UserId: c.UserId, ProjectId: project.id, createdAt: new Date(c.createdAt),
          }, { transaction });
        }
      }
    }
  });
  return orphans.length;
}

module.exports = upgrade;
