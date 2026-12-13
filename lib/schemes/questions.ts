// The questionnaire, described as data. Every question is optional.
import { INCOME, MONTHLY, type Profile } from "./engine";
import { STATE_LIST } from "./data";

export type Question = {
  k: string;
  q: string;
  type: "number" | "seg" | "select" | "yn";
  opts?: [string | number, string][];
  hint?: string;
  show?: (p: Profile) => boolean;
};
export type Step = { title: string; qs: Question[] };

export const STEPS: Step[] = [
  {
    title: "About you",
    qs: [
      { k: "age", q: "Your age", type: "number" },
      { k: "gender", q: "Gender", type: "seg", opts: [["m", "Male"], ["f", "Female"], ["t", "Transgender"]] },
      { k: "state", q: "State / UT", type: "select", opts: STATE_LIST.map((s) => [s, s]) },
      { k: "area", q: "Where do you live?", type: "seg", opts: [["rural", "Village"], ["urban", "Town / city"]] },
      { k: "caste", q: "Category", type: "seg", opts: [["gen", "General"], ["ews", "EWS"], ["obc", "OBC / SEBC"], ["sc", "SC"], ["st", "ST"]] },
      { k: "marital", q: "Marital status", type: "seg", opts: [["single", "Single"], ["married", "Married"], ["widowed", "Widowed"], ["divorced", "Divorced / separated"]] },
    ],
  },
  {
    title: "Money",
    qs: [
      { k: "income", q: "Family income per year", type: "select", opts: INCOME.map((b) => [b.v, b.label]) },
      { k: "monthly", q: "Your own monthly earnings", type: "select", opts: MONTHLY.map((b) => [b.v, b.label]) },
      { k: "taxpayer", q: "Does anyone in your family pay income tax?", type: "yn" },
      { k: "bank", q: "Do you have a bank or post office account?", type: "yn" },
      {
        k: "ration",
        q: "Ration card",
        type: "select",
        opts: [
          ["aay", "Antyodaya (AAY)"],
          ["bpl", "BPL / Yellow / Priority"],
          ["orange", "Orange (Maharashtra)"],
          ["apl", "APL / White / Other"],
          ["none", "No ration card"],
        ],
      },
      { k: "car", q: "Does your family own a four-wheeler? (tractor doesn't count)", type: "yn" },
    ],
  },
  {
    title: "Work & study",
    qs: [
      {
        k: "occ",
        q: "What do you do?",
        type: "select",
        opts: [
          ["farmer", "Farmer"],
          ["worker", "Labourer / daily wage / domestic worker"],
          ["vendor", "Street vendor"],
          ["artisan", "Artisan / craftsperson (tailor, carpenter, potter…)"],
          ["business", "Run a business / shop"],
          ["private", "Private job"],
          ["govt", "Government job"],
          ["student", "Student"],
          ["jobseeker", "Looking for work"],
          ["homemaker", "Homemaker"],
          ["retired", "Retired"],
          ["other", "Other"],
        ],
      },
      {
        k: "edu",
        q: "Highest education",
        type: "select",
        opts: [
          ["below10", "Below Class 10"],
          ["10th", "Class 10"],
          ["12th", "Class 12"],
          ["iti", "ITI / Diploma"],
          ["grad", "Graduate"],
          ["pg", "Post-graduate"],
        ],
      },
      { k: "marks80", q: "Were you in the top 20% of your Class 12 board?", type: "yn", hint: "80th percentile or above", show: (p) => p.occ === "student" },
      { k: "firstJob", q: "Did your first EPF-covered job start on or after 1 Aug 2025?", type: "yn", show: (p) => p.occ === "private" },
      { k: "epfo", q: "Are you a member of EPFO, ESIC or NPS?", type: "yn" },
      { k: "bizIntent", q: "Do you want to start a new business?", type: "yn" },
      { k: "land", q: "Does your family own farmland?", type: "yn" },
      { k: "smallLand", q: "Is it 2 hectares (about 5 acres) or less?", type: "yn", show: (p) => p.land === true },
      { k: "govtFamily", q: "Does anyone in your family have a government job?", type: "yn" },
    ],
  },
  {
    title: "Family & home",
    qs: [
      { k: "pucca", q: "Does your family own a pucca house?", type: "yn" },
      { k: "ownHouse", q: "Do you own a house with a roof where solar panels could go?", type: "yn" },
      { k: "lpg", q: "Does your household have an LPG gas connection?", type: "yn" },
      { k: "ujjwalaOrLB", q: "Do you get Ujjwala gas or Ladki Bahin money?", type: "yn", show: (p) => p.state === "Maharashtra" },
      { k: "child18", q: "Do you have a child under 18?", type: "yn" },
      { k: "daughter10", q: "Do you have a daughter under 10?", type: "yn", show: (p) => p.child18 !== false },
      { k: "daughter2023", q: "Was a daughter born to you on or after 1 April 2023?", type: "yn", show: (p) => p.state === "Maharashtra" && p.child18 !== false },
      { k: "pregnant", q: "Are you pregnant or a new mother?", type: "yn", show: (p) => p.gender !== "m" },
      { k: "disability", q: "Do you have a disability of 40% or more?", type: "yn" },
    ],
  },
];

export const ALL_QUESTIONS = STEPS.flatMap((s) => s.qs);
export const questionLabel = (k: string) => ALL_QUESTIONS.find((q) => q.k === k)?.q || k;

export const DEMO_PROFILE: Profile = {
  age: 34,
  gender: "f",
  state: "Maharashtra",
  area: "rural",
  caste: "obc",
  marital: "married",
  income: 1,
  taxpayer: false,
  bank: true,
  ration: "orange",
  car: false,
  land: true,
  smallLand: true,
  govtFamily: false,
  child18: true,
  daughter10: true,
  daughter2023: true,
};
