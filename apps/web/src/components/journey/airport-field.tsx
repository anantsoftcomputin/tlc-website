"use client";
import { useId, useState } from "react";
// A local lookup avoids sending passenger searches to another service.
const airports = [
  ["DEL", "Delhi"],
  ["BOM", "Mumbai"],
  ["BLR", "Bengaluru"],
  ["MAA", "Chennai"],
  ["CCU", "Kolkata"],
  ["HYD", "Hyderabad"],
  ["AMD", "Ahmedabad"],
  ["LKO", "Lucknow"],
  ["VNS", "Varanasi"],
  ["JAI", "Jaipur"],
  ["GOI", "Goa Dabolim"],
  ["GOX", "Goa Manohar"],
  ["COK", "Kochi"],
  ["CJB", "Coimbatore"],
  ["DXB", "Dubai"],
  ["AUH", "Abu Dhabi"],
  ["SIN", "Singapore"],
  ["BKK", "Bangkok"],
  ["HKT", "Phuket"],
  ["DPS", "Bali Denpasar"],
  ["MLE", "Malé"],
  ["KUL", "Kuala Lumpur"],
  ["LHR", "London Heathrow"],
  ["CDG", "Paris Charles de Gaulle"],
  ["ZRH", "Zurich"],
  ["NRT", "Tokyo Narita"],
  ["HND", "Tokyo Haneda"],
  ["HAN", "Hanoi"],
  ["SGN", "Ho Chi Minh City"],
];
export function AirportField({
  name,
  label,
  initialCode = "",
}: {
  name: string;
  label: string;
  initialCode?: string;
}) {
  const id = useId();
  const [value, setValue] = useState(initialCode);
  const found = airports.find(
    ([code, city]) =>
      `${city} (${code})`.toLowerCase() === value.toLowerCase() ||
      code === value.toUpperCase(),
  );
  const code =
    found?.[0] ||
    (/^[A-Za-z]{3}$/.test(value.trim()) ? value.trim().toUpperCase() : "");
  return (
    <label>
      {label}
      <input
        list={id}
        value={value}
        placeholder="Type a city or airport code"
        required
        onChange={(event) => {
          setValue(event.target.value);
          const valid =
            /^[A-Za-z]{3}$/.test(event.target.value.trim()) ||
            airports.some(
              ([code, city]) =>
                `${city} (${code})`.toLowerCase() ===
                event.target.value.toLowerCase(),
            );
          event.target.setCustomValidity(
            valid
              ? ""
              : "Select a city from the list or enter a three-letter airport code.",
          );
        }}
      />
      <input type="hidden" name={name} value={code} />
      <datalist id={id}>
        {airports.map(([code, city]) => (
          <option key={code} value={`${city} (${code})`} />
        ))}
      </datalist>
      <small>Other airports: enter their three-letter code.</small>
    </label>
  );
}
