const request = require('supertest');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const originalFetch = global.fetch;
let app;
let mongoServer;
let staffToken;
let studentToken;
let unconnectedStudentToken;
let studentRegistrationNumber;

beforeAll(async () => {
  process.env.JWT_SECRET = 'forum-quiz-test-secret';
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
  app = require('../dist/app').default;
});

beforeEach(async () => {
  process.env.GEMINI_API_KEY = '';
  global.fetch = originalFetch;
  const User = require('../dist/models/User').default;
  const ForumQuiz = require('../dist/models/ForumQuiz').default;
  const ForumQuizAttempt = require('../dist/models/ForumQuizAttempt').default;
  await ForumQuizAttempt.deleteMany({});
  await ForumQuiz.deleteMany({});
  await User.deleteMany({});

  const staff = await User.create({
    registrationNumber: 'QUIZ_STAFF',
    password: 'Password@123',
    role: 'staff',
    year: '1',
    semester: '1',
    subject: 'Science',
    teacherCode: 'TQUIZ101'
  });
  const student = await User.create({
    registrationNumber: 'QUIZ_STUDENT',
    password: 'Password@123',
    role: 'student',
    year: '1',
    semester: '1',
    course: 'Science',
    teacherCodes: ['TQUIZ101']
  });
  const unconnectedStudent = await User.create({
    registrationNumber: 'UNCONNECTED_STUDENT',
    password: 'Password@123',
    role: 'student',
    year: '1',
    semester: '1',
    course: 'Science'
  });

  staffToken = jwt.sign({ userId: staff._id.toString(), role: staff.role }, process.env.JWT_SECRET);
  studentToken = jwt.sign({ userId: student._id.toString(), role: student.role }, process.env.JWT_SECRET);
  unconnectedStudentToken = jwt.sign(
    { userId: unconnectedStudent._id.toString(), role: unconnectedStudent.role },
    process.env.JWT_SECRET
  );
  studentRegistrationNumber = student.registrationNumber;
});

afterEach(() => {
  global.fetch = originalFetch;
  process.env.GEMINI_API_KEY = '';
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongoServer.stop();
});

test('requires staff authentication and reports missing AI configuration', async () => {
  await request(app)
    .post('/api/forum/quizzes/generate')
    .send({ topic: 'Fractions' })
    .expect(401);

  await request(app)
    .post('/api/forum/quizzes/generate')
    .set('Authorization', `Bearer ${studentToken}`)
    .send({ topic: 'Fractions' })
    .expect(403);

  const response = await request(app)
    .post('/api/forum/quizzes/generate')
    .set('Authorization', `Bearer ${staffToken}`)
    .send({ topic: 'Fractions' })
    .expect(503);

  expect(response.body.message).toMatch(/GEMINI_API_KEY/);
});

test('teacher reviews and publishes a quiz, connected students get one scored attempt, and staff see the ID and score', async () => {
  process.env.GEMINI_API_KEY = 'test-key';
  const generatedQuestions = Array.from({ length: 10 }, (_, index) => ({
    prompt: `Question ${index + 1}`,
    options: ['Correct', 'Option B', 'Option C', 'Option D'],
    correctAnswerIndex: 0
  }));
  global.fetch = jest.fn().mockResolvedValue({
    ok: true,
    json: async () => ({
      candidates: [{ content: { parts: [{ text: JSON.stringify({ questions: generatedQuestions }) }] } }]
    })
  });

  const generated = await request(app)
    .post('/api/forum/quizzes/generate')
    .set('Authorization', `Bearer ${staffToken}`)
    .send({ topic: 'Fractions' })
    .expect(201);
  expect(generated.body.status).toBe('draft');
  expect(generated.body.questions).toHaveLength(10);

  const notYetPublished = await request(app)
    .get('/api/forum/quizzes')
    .set('Authorization', `Bearer ${studentToken}`)
    .expect(200);
  expect(notYetPublished.body).toHaveLength(0);

  const editedQuestions = generated.body.questions;
  editedQuestions[0].prompt = 'Edited question';
  editedQuestions[0].correctAnswerIndex = 1;
  await request(app)
    .put(`/api/forum/quizzes/${generated.body._id}`)
    .set('Authorization', `Bearer ${staffToken}`)
    .send({ questions: editedQuestions })
    .expect(200);

  await request(app)
    .post(`/api/forum/quizzes/${generated.body._id}/publish`)
    .set('Authorization', `Bearer ${staffToken}`)
    .expect(200);

  const studentQuizzes = await request(app)
    .get('/api/forum/quizzes')
    .set('Authorization', `Bearer ${studentToken}`)
    .expect(200);
  expect(studentQuizzes.body).toHaveLength(1);
  expect(studentQuizzes.body[0].questions[0]).not.toHaveProperty('correctAnswerIndex');

  const otherStudentQuizzes = await request(app)
    .get('/api/forum/quizzes')
    .set('Authorization', `Bearer ${unconnectedStudentToken}`)
    .expect(200);
  expect(otherStudentQuizzes.body).toHaveLength(0);

  const submitted = await request(app)
    .post(`/api/forum/quizzes/${generated.body._id}/attempt`)
    .set('Authorization', `Bearer ${studentToken}`)
    .send({ answers: Array(10).fill(0) })
    .expect(201);
  expect(submitted.body).toEqual({ score: 9, totalQuestions: 10 });

  await request(app)
    .post(`/api/forum/quizzes/${generated.body._id}/attempt`)
    .set('Authorization', `Bearer ${studentToken}`)
    .send({ answers: Array(10).fill(0) })
    .expect(409);

  const staffQuizzes = await request(app)
    .get('/api/forum/quizzes')
    .set('Authorization', `Bearer ${staffToken}`)
    .expect(200);
  expect(staffQuizzes.body[0].attempts).toEqual([
    expect.objectContaining({ studentId: studentRegistrationNumber, score: 9, totalQuestions: 10 })
  ]);
  expect(staffQuizzes.body[0].attempts[0]).not.toHaveProperty('answers');
});
