import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { Request } from 'express';
import {
  getAllQuestions,
  createQuestion,
  getQuestionById,
  addAnswer,
  suggestReply,
  updateQuestionStatus,
  getForumQuizzes,
  generateForumQuiz,
  updateForumQuiz,
  publishForumQuiz,
  submitForumQuizAttempt
} from '../controllers/forumController';
import { protect } from '../middleware/authMiddleware';

const router = Router();
type AuthenticatedRequest = Request & { user: { _id: { toString(): string } } };
const aiGenerationLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => (req as AuthenticatedRequest).user._id.toString(),
  handler: (_req, res) => {
    res.status(429).json({ message: 'AI generation limit reached. Please try again later.' });
  }
});

router.route('/questions')
  .get(getAllQuestions)
  .post(protect, createQuestion);

router.route('/questions/:id')
  .get(getQuestionById);

router.route('/questions/:id/answers')
  .post(protect, addAnswer);

router.route('/questions/:id/suggest-reply')
  .post(protect, aiGenerationLimiter, suggestReply);

router.route('/questions/:id/status')
    .patch(protect, updateQuestionStatus);

router.route('/quizzes')
  .get(protect, getForumQuizzes);

router.route('/quizzes/generate')
  .post(protect, aiGenerationLimiter, generateForumQuiz);

router.route('/quizzes/:id')
  .put(protect, updateForumQuiz);

router.route('/quizzes/:id/publish')
  .post(protect, publishForumQuiz);

router.route('/quizzes/:id/attempt')
  .post(protect, submitForumQuizAttempt);

export default router;
