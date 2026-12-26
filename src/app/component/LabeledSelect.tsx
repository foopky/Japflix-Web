"use client";

import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import styles from "./LabeledSelect.module.css";

/** A select drawn as one button-sized box, with its label inside the border. */
export default function LabeledSelect({
  label,
  value,
  onChange,
  children,
}: {
  label: string;
  value: string | number;
  onChange: (value: string) => void;
  children: ReactNode;
}) {
  return (
    <label className={styles.box}>
      <span className={styles.label}>{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={styles.select}
      >
        {children}
      </select>
      <ChevronDown size={16} aria-hidden className={styles.arrow} />
    </label>
  );
}
