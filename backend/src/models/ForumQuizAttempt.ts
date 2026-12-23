import { Document, Schema, Types, model } from 'mongoose';

export interface IForumQuizAttempt extends Document<Types.ObjectId> {
  quiz: Types.ObjectId;
  student: Types.ObjectId;
  answers: number[];
  score: number;
  totalQuestions: number;
  submittedAt: Date;
}

const forumQuizAttemptSchema = new Schema<IForumQuizAttempt>({
  quiz: { type: Schema.Types.ObjectId, ref: 'ForumQuiz', required: true },
  student: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  answers: { type: [Number], required: true },
  score: { type: Number, required: true, min: 0 },
  totalQuestions: { type: Number, required: true, min: 1 },
  submittedAt: { type: Date, default: Date.now }
});

forumQuizAttemptSchema.index({ quiz: 1, student: 1 }, { unique: true });

export default model<IForumQuizAttempt>('ForumQuizAttempt', forumQuizAttemptSchema);
