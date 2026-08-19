export type DemoPath = "/" | "/practice" | "/review";

export interface DemoQuestion {
  id: string;
  number: number;
  type: "choice" | "tfng" | "text";
  prompt: string;
  options?: readonly { value: string; label: string }[];
  answer: string;
  explanation: string;
  evidence: string;
}

export interface DemoAttempt {
  id: string;
  title: string;
  submittedAt: string;
  correct: number;
  total: number;
}

export const demoPassage = {
  title: "Quiet Libraries, Clear Choices",
  label: "Original reading · 8 minutes",
  sections: [
    {
      label: "A",
      text: "A city library once treated silence as a single rule. Staff posted the same notice in every room, even though the building hosted children, group projects, individual study and online meetings. Complaints continued because a brief laugh in a social area did not affect people in the same way as a long phone call beside a reading desk.",
    },
    {
      label: "B",
      text: "The redesign team mapped each sound every fifteen minutes for two weeks. They recorded its source, duration and location instead of relying only on decibel level. The map revealed that predictability mattered: visitors tolerated activity when they understood where it belonged, but irregular voices inside a quiet room broke concentration quickly.",
    },
    {
      label: "C",
      text: "The new library therefore created three legible zones. Conversation and workshops stayed on the ground floor. The middle floor added enclosed booths for calls and small-group work, while the top floor was reserved for silent study. Materials, lighting and signs changed gradually between zones so visitors could understand the expected behaviour before sitting down.",
    },
    {
      label: "D",
      text: "Six months later, reported noise complaints had fallen by thirty-one per cent. Staff also noticed that more teenage visitors stayed for homework because they could begin together downstairs and move upstairs when they needed focus. The team concluded that sound planning was not simply about reducing volume; it shaped who felt welcome and how confidently people used the building.",
    },
  ],
} as const;

export const demoQuestions: readonly DemoQuestion[] = [
  {
    id: "q1",
    number: 1,
    type: "choice",
    prompt: "What did the original library approach fail to recognise?",
    options: [
      { value: "A", label: "Different sounds affect concentration differently" },
      { value: "B", label: "Children are always louder than adults" },
      { value: "C", label: "Decibel meters cannot work indoors" },
      { value: "D", label: "Visitors dislike every kind of sign" },
    ],
    answer: "A",
    explanation: "The impact depended on the sound, its duration and its setting.",
    evidence: "Section A contrasts a short laugh in a social area with a long call beside a reading desk.",
  },
  {
    id: "q2",
    number: 2,
    type: "tfng",
    prompt: "The team measured sound once each hour.",
    options: [
      { value: "TRUE", label: "TRUE" },
      { value: "FALSE", label: "FALSE" },
      { value: "NOT GIVEN", label: "NOT GIVEN" },
    ],
    answer: "FALSE",
    explanation: "The mapping happened more frequently than the statement claims.",
    evidence: "Section B says the team mapped each sound every fifteen minutes.",
  },
  {
    id: "q3",
    number: 3,
    type: "choice",
    prompt: "Why did the redesign use gradual changes in materials, lighting and signs?",
    options: [
      { value: "A", label: "To reduce construction costs" },
      { value: "B", label: "To make behavioural expectations clear" },
      { value: "C", label: "To hide the call booths" },
      { value: "D", label: "To make the top floor look larger" },
    ],
    answer: "B",
    explanation: "The environmental cues helped visitors read each zone before using it.",
    evidence: "Section C says visitors could understand the expected behaviour before sitting down.",
  },
  {
    id: "q4",
    number: 4,
    type: "text",
    prompt: "Noise complaints fell by __________ per cent.",
    answer: "31",
    explanation: "Enter the number stated in the outcome evidence.",
    evidence: "Section D reports a thirty-one per cent fall in complaints.",
  },
  {
    id: "q5",
    number: 5,
    type: "tfng",
    prompt: "The redesign caused fewer teenage visitors to use the library.",
    options: [
      { value: "TRUE", label: "TRUE" },
      { value: "FALSE", label: "FALSE" },
      { value: "NOT GIVEN", label: "NOT GIVEN" },
    ],
    answer: "FALSE",
    explanation: "The result moved in the opposite direction.",
    evidence: "Section D says more teenage visitors stayed for homework.",
  },
];

export const seededAttempts: readonly DemoAttempt[] = [
  {
    id: "seed-1",
    title: "Pocket wetlands on city roofs",
    submittedAt: "2026-08-18T12:20:00.000Z",
    correct: 9,
    total: 12,
  },
  {
    id: "seed-2",
    title: "How cities remember heat",
    submittedAt: "2026-08-16T08:45:00.000Z",
    correct: 8,
    total: 10,
  },
  {
    id: "seed-3",
    title: "Coastal paths after storms",
    submittedAt: "2026-08-13T13:10:00.000Z",
    correct: 7,
    total: 10,
  },
];

