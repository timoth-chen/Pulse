type PaginationQuery = {
  offset?: unknown;
  limit?: unknown;
};

function ledgerPage<Row>(list: readonly Row[], query: PaginationQuery) {
  const offset = Math.max(0, Math.floor(Number(query.offset) || 0));
  const limit = Math.min(
    2000,
    Math.max(1, Math.floor(Number(query.limit) || 200)),
  );
  return {
    offset,
    limit,
    transactions: list.slice(offset, offset + limit),
    total: list.length,
  };
}

module.exports = { ledgerPage };
