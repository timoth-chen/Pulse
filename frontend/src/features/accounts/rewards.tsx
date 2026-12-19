import { type FormEvent, useId, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  CurrencyInput,
  cadAmount,
} from "../../components/financial/currency-input";
import { FinancialDate } from "../../components/financial/financial-date";
import { SelectField } from "../../components/financial/financial-fields";
import { dateText, money, today } from "../../components/financial/format";
import { Button } from "../../components/ui/button";

type Guide = {
  match: RegExp;
  program: string;
  perks: string[];
  source: string;
  tiers?: string[][];
  rates?: string;
  note?: string;
  perkSource?: string;
  rogers?: boolean;
};
const cardRewardsGuides: Guide[] = [
  {
    match: /\bamerican express cobalt\b/i,
    program: "Membership Rewards",
    perks: [
      "Transfer to participating loyalty programs. Check each partner\u2019s transfer ratio.",
      "Amex Offers must be added to the card when the offer requires it. Travel and purchase coverage have separate eligibility rules.",
    ],
    tiers: [
      [
        "5×",
        "Food & groceries",
        "Eligible Canadian purchases · $2,500 monthly spend cap",
      ],
      ["3×", "Streaming", "Eligible Canadian subscriptions"],
      ["2×", "Gas, transit & rideshare", "Eligible Canadian purchases"],
      ["1×", "Other purchases"],
      ["+1", "Amex Travel Online", "Eligible hotels and car rentals"],
    ],
    source: "https://www.americanexpress.com/ca/en/benefits/cobalt-card/",
  },
  {
    match: /\brogers red world elite mastercard\b/i,
    program: "Cash back",
    rogers: true,
    perks: [
      "A $75 annual roaming credit starts Jan 12, 2027 for eligible roaming purchases.",
      "Check the certificate before booking. Trip cancellation, interruption and delay coverage ended Nov 18, 2026.",
    ],
    perkSource:
      "https://www.rogersbank.com/en/help_centre_answers/upcoming_account_changes/",
    tiers: [
      ["5%", "Select Rogers purchases", "From Nov 18, 2026"],
      ["3%", "Eligible USD purchases"],
      [
        "2%",
        "Other eligible purchases",
        "With qualifying Rogers service · otherwise 1.5%",
      ],
    ],
    note: "After $61,000 in annual spending, the rate is 1.5%. The 1.5× redemption bonus ended Nov 18, 2026.",
    source:
      "https://www.rogersbank.com/en/rogers_red_worldelite_mastercard_details/",
  },
  {
    match: /\bscotia momentum visa infinite\b/i,
    program: "Cash back",
    perks: [
      "Up to $1,000 of eligible mobile device coverage, subject to the certificate and deductible.",
      "Link the card for Shell savings. Visa Infinite also offers an eligible annual GigSky data plan.",
    ],
    perkSource: "https://www.scotiabank.com/momentuminfinite/",
    tiers: [
      ["4%", "Groceries & qualifying recurring bills"],
      ["2%", "Gas, EV charging, transit, rideshare & select delivery"],
      ["1%", "Other eligible purchases"],
    ],
    note: "Each bonus tier has a separate $25,000 annual spending limit. Since Oct 22, 2026, rent (MCC 6513) and tax (MCC 9311) no longer qualify for 4%. Redeem through Scotia from $25.",
    source:
      "https://www.scotiabank.com/ca/en/personal/credit-cards/visa/momentum-infinite-card/welcome-kit/terms-conditions-momentum-infinite.html",
  },
  {
    match: /\bwealthsimple visa infinite privilege\b/i,
    program: "Cash back",
    perks: [
      "Six Visa Airport Companion lounge visits every 12 months after enrolment.",
      "No foreign transaction fee. Select airports offer priority services.",
    ],
    perkSource:
      "https://help.wealthsimple.com/hc/en-ca/articles/40719871760667-Compare-Visa-Infinite-and-Visa-Infinite-Privilege-credit-cards",
    tiers: [["2%", "Eligible purchases", "Unlimited"]],
    note: "Redeem manually into an eligible Wealthsimple account.",
    source:
      "https://help.wealthsimple.com/hc/en-ca/articles/37750003281563-Earn-cash-back-with-your-credit-card",
  },
  {
    match: /\btd aeroplan visa infinite\b/i,
    program: "Aeroplan points",
    perks: [
      "Link the card to Aeroplan for the first checked bag on eligible Air Canada itineraries, for up to nine travellers on the same reservation.",
      "Eligible NEXUS application fee credit of up to $100 CAD per cardholder every 48 months.",
    ],
    perkSource:
      "https://www.td.com/ca/en/personal-banking/products/credit-cards/aeroplan/aeroplan-visa-infinite-card/welcome-guide",
    tiers: [
      ["1.5×", "Groceries, gas, EV charging & Air Canada"],
      ["1×", "Other eligible purchases"],
    ],
    note: "First checked bag benefit on eligible Air Canada itineraries.",
    source:
      "https://www.td.com/ca/en/personal-banking/products/credit-cards/aeroplan/aeroplan-visa-infinite-card",
  },
  {
    match: /\brbc ion\+ visa\b/i,
    program: "Avion Rewards",
    perks: [
      "Link your RBC card to a Petro-Points account for eligible fuel savings and extra points.",
    ],
    rates:
      "3× on eligible groceries, dining, delivery, transit, rideshare, gas, EV charging, streaming and gaming or digital subscriptions. 1× on other eligible purchases.",
    source: "https://www.rbcroyalbank.com/credit-cards/rbc-ion-plus-visa.html",
  },
  {
    match: /\bscotiabank passport visa infinite\b/i,
    program: "Scene+",
    perks: [
      "Redeem Scene+ points through eligible partners or against eligible travel.",
    ],
    perkSource:
      "https://www.scotiabank.com/ca/en/personal/programs-services/sceneplus-rewards/earn-redeem.html",
    rates:
      "3× at participating grocers, 2× on other eligible groceries, dining, entertainment and daily transit, 1× on other eligible purchases.",
    source:
      "https://www.scotiabank.com/ca/en/personal/credit-cards/visa/passport-infinite-card/welcome-kit/scene-program.html",
  },
];

type Reward = { date: string; unit: "cashback" | "points"; amount: number };
type Offer = { terms: string; deadline: string; status: string };
type Transaction = {
  id: string;
  amount: number;
  category: string;
  date: string;
  displayName?: string;
  merchant?: string;
  pending?: boolean;
  hidden?: boolean;
};
type Props = {
  account: {
    name: string;
    displayName?: string;
    sourceName?: string;
    rewardHistory?: Reward[];
    welcomeOffer?: Offer;
  };
  transactions: Transaction[];
  saveReward: (value: Reward) => Promise<Reward>;
  saveOffer: (value: Offer) => Promise<void>;
};
const rewardBalance = (entry: Reward) =>
  entry.unit === "cashback"
    ? money(entry.amount)
    : `${entry.amount.toLocaleString("en-CA")} points`;
const states = [
  { value: "unverified", label: "Unverified" },
  { value: "in-progress", label: "In progress" },
  { value: "completed", label: "Completed" },
  { value: "expired", label: "Expired" },
];
const message = (error: unknown) =>
  error instanceof Error
    ? error.message
    : "The rewards record could not be saved.";
const bonus = (row: Transaction) =>
  row.amount > 0 &&
  /\b(?:welcome|spend) bonus\b/i.test(row.displayName || row.merchant || "");

function RewardHistory({
  records,
  initialUnit,
  save,
}: {
  records: Reward[];
  initialUnit: Reward["unit"];
  save: Props["saveReward"];
}) {
  const id = useId();
  const [history, setHistory] = useState(records);
  const [unit, setUnit] = useState(initialUnit);
  const [date, setDate] = useState(today);
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const sorted = [...history].sort(
    (a, b) => b.date.localeCompare(a.date) || a.unit.localeCompare(b.unit),
  );
  const latest = ["points", "cashback"].flatMap((kind) => {
    const entry = sorted.find((row) => row.unit === kind);
    return entry ? [rewardBalance(entry)] : [];
  });
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setStatus("");
    setBusy(true);
    try {
      const value = unit === "cashback" ? cadAmount(amount) : Number(amount);
      if (
        !amount.trim() ||
        !Number.isFinite(value) ||
        value < 0 ||
        value > 1e9 ||
        (unit === "points" && !Number.isInteger(value))
      )
        throw Error("Enter a valid non-negative rewards balance.");
      const entry = await save({ date, unit, amount: value });
      setHistory((before) => [
        ...before.filter(
          (row) => row.date !== entry.date || row.unit !== entry.unit,
        ),
        entry,
      ]);
      setAmount("");
      setStatus("Rewards balance saved.");
    } catch (error) {
      setError(message(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="tw:border-t tw:border-line tw:pt-3">
      <summary className="tw:cursor-pointer tw:font-medium">
        Rewards history{latest.length ? ` · ${latest.join(" and ")}` : ""}
      </summary>
      <p className="tw:my-2 tw:text-sm tw:text-subtle">
        Record the available balance shown by the issuer. The same date and
        reward type updates that entry.
      </p>
      <ul className="tw:my-2 tw:list-none tw:divide-y tw:divide-line tw:p-0">
        {sorted.map((row) => (
          <li
            key={`${row.date}:${row.unit}`}
            className="tw:flex tw:flex-wrap tw:justify-between tw:gap-2 tw:py-1 tw:text-sm"
          >
            <span>{dateText(row.date)}</span>
            <strong>{rewardBalance(row)}</strong>
          </li>
        ))}
      </ul>
      <form
        className="pulse-financial-form"
        onSubmit={(event) => void submit(event)}
      >
        <FinancialDate
          label="As of"
          value={date}
          onChange={setDate}
          required
          disabled={busy}
        />
        <SelectField
          label="Reward type"
          value={unit}
          change={(value) => {
            setUnit(value === "points" ? "points" : "cashback");
            setAmount("");
          }}
          options={[
            { value: "cashback", label: "Cash back (CAD)" },
            { value: "points", label: "Points" },
          ]}
          disabled={busy}
        />
        <div className="pulse-financial-field">
          <label htmlFor={id}>Available balance</label>
          {unit === "cashback" ? (
            <CurrencyInput
              id={id}
              required
              value={amount}
              onChange={setAmount}
              disabled={busy}
            />
          ) : (
            <input
              id={id}
              type="number"
              inputMode="numeric"
              min="0"
              max="1000000000"
              step="1"
              required
              value={amount}
              onChange={(event) => setAmount(event.currentTarget.value)}
              disabled={busy}
            />
          )}
        </div>
        <div>
          <Button type="submit" disabled={busy}>
            Save balance
          </Button>
        </div>
        {status && (
          <p role="status" className="tw:text-positive tw:text-sm">
            {status}
          </p>
        )}
        {error && (
          <p role="alert" className="tw:text-negative tw:text-sm">
            {error}
          </p>
        )}
      </form>
    </details>
  );
}

function WelcomeOffer({
  initial,
  credits,
  save,
}: {
  initial?: Offer;
  credits: Transaction[];
  save: Props["saveOffer"];
}) {
  const id = useId();
  const [offer, setOffer] = useState(
    initial || { terms: "", deadline: "", status: "unverified" },
  );
  const [draft, setDraft] = useState(offer);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await save(draft);
      setOffer(draft);
      setOpen(false);
    } catch (failure) {
      setError(message(failure));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="tw:grid tw:gap-2 tw:border-t tw:border-line tw:pt-3">
      <strong>Welcome offer</strong>
      <p className="tw:m-0 tw:text-sm tw:text-subtle">
        {states.find((state) => state.value === offer.status)?.label ||
          "Unverified"}
        {offer.deadline ? ` · Deadline ${dateText(offer.deadline)}` : ""}
      </p>
      {offer.terms && (
        <p className="tw:m-0 tw:text-sm tw:wrap-anywhere">{offer.terms}</p>
      )}
      {credits.map((t) => (
        <p className="tw:m-0 tw:text-sm" key={t.id}>
          {t.displayName || t.merchant} · {money(t.amount)} · {dateText(t.date)}
        </p>
      ))}
      <details
        open={open}
        onToggle={(event) => setOpen(event.currentTarget.open)}
      >
        <summary className="tw:cursor-pointer tw:font-medium">
          Edit offer
        </summary>
        <form
          className="pulse-financial-form tw:mt-2"
          onSubmit={(event) => void submit(event)}
        >
          <div className="pulse-financial-field">
            <label htmlFor={id}>Opening offer terms</label>
            <textarea
              id={id}
              maxLength={1500}
              value={draft.terms}
              onChange={(event) =>
                setDraft({ ...draft, terms: event.currentTarget.value })
              }
              disabled={busy}
            />
          </div>
          <FinancialDate
            label="Deadline"
            value={draft.deadline}
            onChange={(deadline) => setDraft({ ...draft, deadline })}
            disabled={busy}
          />
          <SelectField
            label="Status"
            value={draft.status}
            change={(status) => setDraft({ ...draft, status })}
            options={states}
            disabled={busy}
          />
          <div>
            <Button type="submit" disabled={busy}>
              Save offer
            </Button>
          </div>
          {error && (
            <p role="alert" className="tw:text-negative tw:text-sm">
              {error}
            </p>
          )}
        </form>
      </details>
    </section>
  );
}
function CardRewards({ account, transactions, saveReward, saveOffer }: Props) {
  const guide = cardRewardsGuides.find((entry) =>
    [account.name, account.displayName, account.sourceName].some((name) =>
      entry.match.test(name || ""),
    ),
  );
  const credits = transactions.filter(
    (t) => !t.pending && !t.hidden && t.category === "Cashback",
  );
  const cents = credits.reduce((sum, t) => sum + Math.round(t.amount * 100), 0);
  const bonusCents = credits
    .filter(bonus)
    .reduce((sum, t) => sum + Math.round(t.amount * 100), 0);
  return (
    <section className="pulse-panel tw:grid tw:gap-3">
      <h3 className="tw:m-0 tw:text-base">Rewards</h3>
      {guide && (
        <>
          <p className="tw:m-0 tw:text-sm tw:text-subtle">{guide.program}</p>
          {guide.tiers ? (
            <div className="tw:grid tw:grid-cols-2 tw:gap-2">
              {guide.tiers.map(([rate, label, detail]) => (
                <div
                  key={label}
                  className="tw:grid tw:content-start tw:gap-1 tw:rounded-lg tw:border tw:border-line tw:p-2"
                >
                  <strong className="tw:text-xl tw:text-accent">{rate}</strong>
                  <span className="tw:text-xs tw:font-medium">{label}</span>
                  {detail && <small className="tw:text-subtle">{detail}</small>}
                </div>
              ))}
            </div>
          ) : (
            <p className="tw:m-0 tw:text-sm">{guide.rates}</p>
          )}
          {guide.note && (
            <p className="tw:m-0 tw:text-sm tw:text-subtle">{guide.note}</p>
          )}
          <a
            className="tw:text-sm tw:text-link"
            href={guide.source}
            target="_blank"
            rel="noopener noreferrer"
          >
            Issuer terms ↗
          </a>
        </>
      )}
      <div className="tw:grid tw:gap-1">
        <strong className="tw:text-xl tw:text-accent tw:tabular-nums">
          {money(cents / 100)}
        </strong>
        <span className="tw:text-sm">Cashback posted to this card</span>
        <small className="tw:text-subtle">
          {credits.length
            ? credits.length +
              " recorded entries" +
              (bonusCents
                ? ` · includes ${money(bonusCents / 100)} in bonus credits`
                : "")
            : "No cashback credits recorded on this card."}
        </small>
      </div>
      <details className="tw:border-t tw:border-line tw:pt-3">
        <summary className="tw:cursor-pointer tw:font-medium">
          Additional perks
        </summary>
        {guide ? (
          <>
            <ul className="tw:my-2 tw:list-disc tw:ps-5 tw:text-sm tw:text-subtle">
              {guide.perks.map((perk) => (
                <li key={perk}>{perk}</li>
              ))}
            </ul>
            <a
              className="tw:text-sm tw:text-link"
              href={guide.perkSource || guide.source}
              target="_blank"
              rel="noopener noreferrer"
            >
              Issuer benefit details ↗
            </a>
          </>
        ) : (
          <p className="tw:text-sm tw:text-subtle">
            Confirm the card product to see issuer perks.
          </p>
        )}
      </details>
      {guide?.rogers && (
        <section className="tw:grid tw:gap-2 tw:border-t tw:border-line tw:pt-3">
          <strong>Chexy · +1% cash back</strong>
          <p className="tw:m-0 tw:text-sm tw:text-subtle">
            Nov 11, 2026 – May 10, 2027. Up to $10,000 in eligible posted
            payments for this card ($100 maximum bonus). Up to 3% total with
            eligible Rogers service, before Chexy’s 1.75% fee.
          </p>
          <a
            className="tw:text-sm tw:text-link"
            href="https://chexy.co/rogers"
            target="_blank"
            rel="noopener noreferrer"
          >
            Chexy offer terms ↗
          </a>
        </section>
      )}
      {guide?.tiers && (
        <WelcomeOffer
          initial={account.welcomeOffer}
          credits={transactions.filter((t) => !t.pending && bonus(t))}
          save={saveOffer}
        />
      )}
      <RewardHistory
        records={account.rewardHistory || []}
        initialUnit={
          guide && guide.program !== "Cash back" ? "points" : "cashback"
        }
        save={saveReward}
      />
    </section>
  );
}
export function mountCardRewards(host: HTMLElement, props: Props) {
  const root = createRoot(host);
  root.render(<CardRewards {...props} />);
  return () => root.unmount();
}
