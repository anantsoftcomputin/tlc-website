"use client";
export function ChildrenAges({
  value,
  onChange,
  room,
}: {
  value: string;
  onChange: (value: string) => void;
  room: number;
}) {
  const ages = value.trim() ? value.split(",").map((age) => age.trim()) : [];
  return (
    <div className="children-ages">
      <span>Children’s ages at arrival</span>
      {ages.map((age, index) => (
        <div key={index}>
          <select
            aria-label={`Child ${index + 1} age in room ${room}`}
            value={age}
            onChange={(event) =>
              onChange(
                ages
                  .map((item, i) => (i === index ? event.target.value : item))
                  .join(", "),
              )
            }
          >
            <option value="?">Choose age</option>
            {Array.from({ length: 18 }, (_, age) => (
              <option key={age} value={age}>
                {age === 0
                  ? "Under 1 year"
                  : `${age} ${age === 1 ? "year" : "years"}`}
              </option>
            ))}
          </select>
          <button
            type="button"
            aria-label={`Remove child ${index + 1} from room ${room}`}
            onClick={() =>
              onChange(ages.filter((_, i) => i !== index).join(", "))
            }
          >
            Remove
          </button>
        </div>
      ))}
      {ages.length < 4 && (
        <button
          type="button"
          onClick={() => onChange([...ages, "?"].join(", "))}
        >
          Add a child or infant
        </button>
      )}
      <small>Hotel rates depend on each child’s age on arrival.</small>
    </div>
  );
}
