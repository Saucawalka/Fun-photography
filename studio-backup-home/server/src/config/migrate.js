const { db } = require('../models');

// db.sync() only creates missing tables. This adds columns introduced by later versions to tables that already exist,
// so a live database keeps its data. Every new column has a default, so old rows stay valid.
async function addMissingColumns() {
  const qi = db.getQueryInterface();
  for (const model of Object.values(db.models)) {
    const table = model.getTableName();
    const existing = await qi.describeTable(table);
    for (const [name, attr] of Object.entries(model.rawAttributes)) {
      const field = attr.field || name;
      if (existing[field] || attr.primaryKey) continue;
      const { type, allowNull, defaultValue } = attr;
      await qi.addColumn(table, field, { type, allowNull: allowNull !== false, defaultValue });
    }
  }
  // Bookings made before packages existed: the listed price is what they were booked at.
  await db.query('UPDATE "Bookings" SET "listPrice" = "price" WHERE "listPrice" = 0');
}

module.exports = { addMissingColumns };
