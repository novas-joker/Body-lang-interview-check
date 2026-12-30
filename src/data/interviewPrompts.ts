export interface InterviewQuestionSet {
  role: string;
  questions: string[];
}

export const INTERVIEW_QUESTION_SETS: InterviewQuestionSet[] = [
  {
    role: 'Backend Software Engineer',
    questions: [
      'Tell me about a time you debugged a production issue under tight time pressure.',
      'Walk me through a system bottleneck you identified and how you scaled it.',
      'Describe a technical disagreement with a teammate and how you reached consensus.',
    ],
  },
  {
    role: 'Frontend Software Engineer',
    questions: [
      'Describe a complex UI performance issue you diagnosed and fixed in production.',
      'Tell me about a feature where you balanced accessibility requirements with a tight deadline.',
      'How do you decide when to build a custom component versus adopting a library?',
    ],
  },
  {
    role: 'Product Manager',
    questions: [
      'Tell me about a time you deprioritized a requested feature using customer evidence.',
      'Walk me through a launch that did not meet expectations and what you changed afterward.',
      'How do you align engineering and design when timelines conflict?',
    ],
  },
  {
    role: 'Data Analyst / Scientist',
    questions: [
      'Explain a messy dataset or metric discrepancy you uncovered and how you resolved it.',
      'Describe a time your analysis changed a stakeholder decision.',
      'How do you communicate statistical uncertainty to non-technical leaders?',
    ],
  },
  {
    role: 'General Behavioral',
    questions: [
      'Tell me about yourself and what led you to apply for this role.',
      'Describe a project you are most proud of and the specific impact you had.',
      'Tell me about a mistake you made at work and what you learned from it.',
    ],
  },
];
