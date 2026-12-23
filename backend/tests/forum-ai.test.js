const request = require('supertest');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const originalFetch = global.fetch;
let app;
let mongoServer;
let token;
let question;

beforeAll(async () => {
  process.env.JWT_SECRET = 'forum-ai-test-secret';
  process.env.GEMINI_API_KEY = '';
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());

  const User = require('../dist/models/User').default;
  const Question = require('../dist/models/Question').default;
  const user = await User.create({
    registrationNumber: 'FORUM_AI_TEST',
    password: 'Password@123',
    role: 'student',
    year: '1',
    semester: '1',
    course: 'CSE'
  });
  token = jwt.sign({ userId: user._id.toString(), role: user.role }, process.env.JWT_SECRET);
  question = await Question.create({
    title: 'How do I prepare for an exam?',
    content: 'I need help making a study plan.',
    author: user._id
  });
  app = require('../dist/app').default;
});

afterEach(() => {
  global.fetch = originalFetch;
  process.env.GEMINI_API_KEY = '';
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongoServer.stop();
});

test('requires authentication for AI reply suggestions', async () => {
  await request(app)
    .post(`/api/forum/questions/${question._id}/suggest-reply`)
    .expect(401);
});

test('returns a clear setup error when the Gemini key is missing', async () => {
  const response = await request(app)
    .post(`/api/forum/questions/${question._id}/suggest-reply`)
    .set('Authorization', `Bearer ${token}`)
    .expect(503);

  expect(response.body.message).toMatch(/GEMINI_API_KEY/);
});

test('returns the generated draft without posting it', async () => {
  process.env.GEMINI_API_KEY = 'test-key';
  global.fetch = jest.fn().mockResolvedValue({
    ok: true,
    json: async () => ({ candidates: [{ content: { parts: [{ text: 'Break the material into short study sessions.' }] } }] })
  });

  const response = await request(app)
    .post(`/api/forum/questions/${question._id}/suggest-reply`)
    .set('Authorization', `Bearer ${token}`)
    .expect(200);

  expect(response.body.suggestion).toBe('Break the material into short study sessions.');
  expect(global.fetch.mock.calls[0][0]).toBe(
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent'
  );
  expect(global.fetch.mock.calls[0][1].headers['x-goog-api-key']).toBe('test-key');
  expect(JSON.parse(global.fetch.mock.calls[0][1].body).contents[0].parts[0].text).toContain(question.title);
});

test('reports Gemini service unavailability as a temporary error', async () => {
  process.env.GEMINI_API_KEY = 'test-key';
  global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 503 });

  const response = await request(app)
    .post(`/api/forum/questions/${question._id}/suggest-reply`)
    .set('Authorization', `Bearer ${token}`)
    .expect(503);

  expect(response.body.message).toMatch(/temporarily unavailable/i);
});
