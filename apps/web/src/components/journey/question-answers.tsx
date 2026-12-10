"use client";

const choices: Array<[RegExp, string[]]> = [
  [
    /(?=.*flight)(?=.*(?:hotel|accommodation|stay))(?=.*book)/i,
    [
      "Flights and hotels booked",
      "Only flights booked",
      "Only hotels booked",
      "Neither booked",
    ],
  ],
  [
    /how many nights|length of (?:your |the )?stay|trip duration/i,
    ["3 nights", "5 nights", "7 nights", "10 nights"],
  ],
  [
    /how many (?:adults|travellers|travelers|people)|who.*travell?ing/i,
    ["1 adult", "2 adults", "2 adults and 1 child", "2 adults and 2 children"],
  ],
  [
    /total.*budget|budget.*in mind|budget range/i,
    ["₹1 lakh total", "₹2 lakh total", "₹3 lakh total"],
  ],
  [/dates.*flexible|flexible.*dates/i, ["My dates are flexible"]],
  [
    /flight.*(?:booked|book)|booked.*flight/i,
    ["Flights already booked", "Flights still needed"],
  ],
  [
    /relax.*(?:pace|packed)|(?:prefer|what).*pace/i,
    ["Relaxed pace", "Balanced pace", "Busy days"],
  ],
  [
    /interest|experiences.*enjoy|activities.*enjoy/i,
    ["Nature and beaches", "Food and culture", "Wildlife"],
  ],
  [
    /where would you like to go.*help choosing/i,
    ["Help me choose a destination"],
  ],
  [/retry the place search/i, ["Retry the place search", "Broaden the theme"]],
];
export function QuestionAnswers({
  question,
  disabled,
  answer,
  write,
}: {
  question: string;
  disabled: boolean;
  answer: (text: string) => void;
  write: () => void;
}) {
  const alternative = question.match(
    /^(?:would you (?:prefer|rather|like(?: to)?)|do you prefer) (.{1,65}?) or (.{1,65}?)\?$/i,
  );
  const options =
    choices.find(([pattern]) => pattern.test(question))?.[1] ??
    (alternative
      ? alternative
          .slice(1)
          .map((text) => text[0].toUpperCase() + text.slice(1))
      : /^(?:are|is|do|does|have|has|can|would|should) you\b/i.test(question) &&
          !/\bor\b/i.test(question)
        ? ["Yes", "No"]
        : []);
  return (
    <div className="tara-question">
      <p>{question}</p>
      <div role="group" aria-label={question}>
        {options.map((option) => (
          <button
            type="button"
            key={option}
            disabled={disabled}
            onClick={() => answer(option)}
          >
            {option}
          </button>
        ))}
        <button type="button" disabled={disabled} onClick={write}>
          {options.length ? "My own answer" : "Answer Tara"}
        </button>
      </div>
    </div>
  );
}
