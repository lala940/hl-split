// Verifies which expenses each report scope asks the DB for (models are mocked).
jest.mock('../models/Group', () => ({ find: jest.fn() }));
jest.mock('../models/Expense', () => ({ find: jest.fn() }));
jest.mock('../utils/pdfGenerator', () => ({ generateReportFile: jest.fn(async () => ({ filename: 'x.pdf' })) }));

const Group = require('../models/Group');
const Expense = require('../models/Expense');
const { generateReport } = require('./reportController');

function run(body) {
  return new Promise((resolve) => {
    const req = { body, user: { id: 'u1' } };
    const res = { status: (c) => ({ json: (j) => resolve({ code: c, json: j }) }) };
    generateReport(req, res, (err) => resolve({ err }));
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  Expense.find.mockReturnValue({ populate: () => ({ populate: () => ({ sort: async () => [] }) }) });
});

test('personal scope: no group lookup, queries only the user\'s personal expenses', async () => {
  const out = await run({ groupId: 'personal', format: 'PDF statement' });
  expect(out.code).toBe(201);
  expect(Group.find).not.toHaveBeenCalled();
  expect(Expense.find.mock.calls[0][0]).toMatchObject({ isPersonal: true, createdBy: 'u1' });
});

test('personal scope works for a user who is in no groups', async () => {
  Group.find.mockResolvedValue([]);
  expect((await run({ groupId: 'personal', format: 'CSV export' })).code).toBe(201);
});

test('everything scope: groups OR personal, and allowed with zero groups', async () => {
  Group.find.mockResolvedValue([]);
  const out = await run({ groupId: 'everything', format: 'Excel export' });
  expect(out.code).toBe(201);
  expect(Expense.find.mock.calls[0][0].$or).toHaveLength(2);
});

test('all-groups scope is unchanged: still 404s when the user has no groups, never includes personal', async () => {
  Group.find.mockResolvedValue([]);
  const out = await run({ groupId: 'all', format: 'PDF statement' });
  expect(out.err.statusCode).toBe(404);

  Group.find.mockResolvedValue([{ _id: 'g1', name: 'Goa' }]);
  await run({ groupId: 'all', format: 'PDF statement' });
  expect(Expense.find.mock.calls[0][0].isPersonal).toEqual({ $ne: true });
});