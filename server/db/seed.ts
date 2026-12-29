import "dotenv/config";
import type Database from "better-sqlite3";
import { fileURLToPath } from "node:url";
import { createDatabase } from "../src/db.js";

const branches = [
  { id: 1, code: "MUM001", name: "Fort Branch", city: "Mumbai", region: "West" },
  { id: 2, code: "DEL001", name: "Connaught Place Branch", city: "New Delhi", region: "North" },
  { id: 3, code: "BLR001", name: "MG Road Branch", city: "Bengaluru", region: "South" },
  { id: 4, code: "CHE001", name: "T Nagar Branch", city: "Chennai", region: "South" },
  { id: 5, code: "KOL001", name: "Park Street Branch", city: "Kolkata", region: "East" },
  { id: 6, code: "HYD001", name: "Banjara Hills Branch", city: "Hyderabad", region: "South" },
];

const customers = [
  { id: 1, code: "CUST001", name: "Aarav Sharma", branchId: 1, segment: "retail" },
  { id: 2, code: "CUST002", name: "Ananya Iyer", branchId: 2, segment: "retail" },
  { id: 3, code: "CUST003", name: "Rohan Mehta", branchId: 3, segment: "retail" },
  { id: 4, code: "CUST004", name: "Priya Nair", branchId: 4, segment: "retail" },
  { id: 5, code: "CUST005", name: "Vikram Patel", branchId: 5, segment: "sme" },
  { id: 6, code: "CUST006", name: "Meera Reddy", branchId: 6, segment: "sme" },
  { id: 7, code: "CUST007", name: "Kabir Rao", branchId: 1, segment: "sme" },
  { id: 8, code: "CUST008", name: "Ishita Das", branchId: 2, segment: "sme" },
  { id: 9, code: "CUST009", name: "Arjun Singh", branchId: 3, segment: "retail" },
  { id: 10, code: "CUST010", name: "Diya Kapoor", branchId: 4, segment: "retail" },
  { id: 11, code: "CUST011", name: "Neel Shah", branchId: 5, segment: "sme" },
  { id: 12, code: "CUST012", name: "Sara Thomas", branchId: 6, segment: "sme" },
];

const months = [
  "2026-01", "2026-02", "2026-03", "2026-04",
  "2026-05", "2026-06", "2026-07", "2026-08",
];
const rejectionReasons = ["Incomplete documents", "Eligibility criteria not met", "Duplicate application"];
const transactionTypes = ["upi", "neft", "imps", "card", "rtgs"];

export function seedDatabase(database: Database.Database): void {
  const seed = database.transaction(() => {
    const insertBranch = database.prepare(
      "INSERT OR IGNORE INTO branches (id, branch_code, name, city, region) VALUES (?, ?, ?, ?, ?)",
    );
    const insertCustomer = database.prepare(
      "INSERT OR IGNORE INTO customers (id, customer_code, full_name, branch_id, segment) VALUES (?, ?, ?, ?, ?)",
    );
    const insertApplication = database.prepare(
      `INSERT OR IGNORE INTO onboarding_applications
        (id, branch_id, segment, status, rejection_reason, submitted_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    );
    const insertTransaction = database.prepare(
      `INSERT OR IGNORE INTO transactions
        (id, customer_id, amount_inr, txn_type, status, occurred_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    );

    for (const branch of branches) {
      insertBranch.run(branch.id, branch.code, branch.name, branch.city, branch.region);
    }

    for (const customer of customers) {
      insertCustomer.run(
        customer.id,
        customer.code,
        customer.name,
        customer.branchId,
        customer.segment,
      );
    }

    let applicationId = 1;
    for (const [monthIndex, month] of months.entries()) {
      for (let branchId = 1; branchId <= branches.length; branchId += 1) {
        for (let applicationInBranch = 0; applicationInBranch < 2; applicationInBranch += 1) {
          const status = getApplicationStatus(branchId, applicationInBranch, monthIndex);
          const day = String(3 + ((branchId * 4 + applicationInBranch * 11 + monthIndex) % 25)).padStart(2, "0");
          insertApplication.run(
            applicationId,
            branchId,
            (applicationId + monthIndex) % 2 === 0 ? "retail" : "sme",
            status,
            status === "rejected" ? rejectionReasons[applicationId % rejectionReasons.length] : null,
            `${month}-${day}T10:00:00.000Z`,
          );
          applicationId += 1;
        }
      }
    }

    let transactionId = 1;
    for (const customer of customers) {
      for (let monthIndex = 0; monthIndex < months.length; monthIndex += 1) {
        for (let transactionInMonth = 0; transactionInMonth < 3; transactionInMonth += 1) {
          const day = String(2 + transactionInMonth * 9 + (customer.id % 5)).padStart(2, "0");
          const amount = (13 - customer.id) * 4200 + (monthIndex + 1) * 1750 + transactionInMonth * 625;
          insertTransaction.run(
            transactionId,
            customer.id,
            amount,
            transactionTypes[(customer.id + monthIndex + transactionInMonth) % transactionTypes.length],
            transactionId % 17 === 0 ? "failed" : "completed",
            `${months[monthIndex]}-${day}T14:30:00.000Z`,
          );
          transactionId += 1;
        }
      }
    }
  });

  seed();
}

function getApplicationStatus(
  branchId: number,
  applicationInBranch: number,
  monthIndex: number,
): "approved" | "rejected" | "pending" {
  if (branchId === 6) {
    return monthIndex % 4 === 0 && applicationInBranch === 1 ? "pending" : "rejected";
  }
  if (branchId === 3 && applicationInBranch === 1 && monthIndex % 3 === 0) {
    return "pending";
  }
  if (applicationInBranch === 0 && monthIndex % (branchId === 2 ? 3 : 4) === 0) {
    return "rejected";
  }
  return "approved";
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const database = createDatabase(process.env.DB_PATH ?? "./data/banking.sqlite");
  try {
    seedDatabase(database);
    for (const table of ["branches", "customers", "onboarding_applications", "transactions"]) {
      const count = database.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get() as { count: number };
      console.log(`${table}: ${count.count}`);
    }
  } finally {
    database.close();
  }
}
