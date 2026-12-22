"use strict";

const { loanPlan, loanScenario } = require("./loan-plan");

function registerLoanRoutes(app, { requireAuth, readDb, today, round }) {
  app.post("/api/loans/:id/preview", requireAuth, (req, res) => {
    const loan = readDb(req).loans.find(({ id }) => id === req.params.id);
    if (!loan) return res.status(404).json({ error: "Loan not found in this owner view." });
    try {
      res.json(loanScenario(loan, req.body.monthlyPayment, req.body.apr, today()));
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  });

  app.get("/api/loans-overview", requireAuth, (req, res) => {
    const loans = readDb(req).loans.map((loan) => loanPlan(loan, today()));
    res.json({
      loans,
      totalOwed: round(loans.reduce((total, loan) => total + (Number(loan.balance) || 0), 0)),
      totalMonthlyPayments: round(
        loans.reduce((total, loan) => total + (Number(loan.monthlyPayment) || 0), 0),
      ),
    });
  });
}

module.exports = { registerLoanRoutes, loanProgress: loanPlan };
