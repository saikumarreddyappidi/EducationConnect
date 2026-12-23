import { Document, Schema, Types, model } from 'mongoose';

export interface IForumQuizQuestion {
  prompt: string;
  options: string[];
  correctAnswerIndex: number;
}

export interface IForumQuiz extends Document<Types.ObjectId> {
  topic: string;
  createdBy: Types.ObjectId;
  teacherCode: string;
  questions: IForumQuizQuestion[];
  status: 'draft' | 'published';
  createdAt: Date;
  publishedAt?: Date | null;
}

const quizQuestionSchema = new Schema<IForumQuizQuestion>(
  {
    prompt: { type: String, required: true, trim: true },
    options: {
      type: [{ type: String, required: true, trim: true }],
      validate: {
        validator: (options: string[]) => options.length === 4,
        message: 'Each quiz question must have four options.'
      }
    },
    correctAnswerIndex: { type: Number, required: true, min: 0, max: 3 }
  },
  { _id: false }
);

const forumQuizSchema = new Schema<IForumQuiz>({
  topic: { type: String, required: true, trim: true, maxlength: 200 },
  createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  teacherCode: { type: String, required: true, index: true },
  questions: {
    type: [quizQuestionSchema],
    validate: {
      validator: (questions: IForumQuizQuestion[]) => questions.length === 10,
      message: 'Each quiz must contain ten questions.'
    }
  },
  status: { type: String, enum: ['draft', 'published'], default: 'draft', index: true },
  createdAt: { type: Date, default: Date.now },
  publishedAt: { type: Date, default: null }
});

export default model<IForumQuiz>('ForumQuiz', forumQuizSchema);
