"use client";

import { pillClass } from "@/components/ui/selectedState";

export type PoliticalOperationsTab = "overview" | "presidentialElection";

interface Props {
  activeTab: PoliticalOperationsTab;
  onChange: (tab: PoliticalOperationsTab) => void;
}

export function PoliticalOperationsTabs({ activeTab, onChange }: Props) {
  const tabs: Array<{ id: PoliticalOperationsTab; label: string }> = [
    { id: "overview", label: "Overview" },
    { id: "presidentialElection", label: "Presidential election" },
  ];

  return (
    <nav className="flex gap-1 overflow-x-auto border-b border-card-border pb-2" role="tablist">
      {tabs.map((t) => (
        <button
          key={t.id}
          role="tab"
          aria-selected={activeTab === t.id}
          onClick={() => onChange(t.id)}
          className={`shrink-0 whitespace-nowrap px-4 py-1.5 text-body ${pillClass(
            activeTab === t.id
          )}`}
        >
          {t.label}
        </button>
      ))}
    </nav>
  );
}
