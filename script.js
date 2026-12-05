// ===== Element selectors =====
const purchaseForm = document.getElementById("purchase-form");
const addPurchaseButton = document.getElementById("add-purchase-btn");
const cancelFormButton = document.getElementById("cancel-form-btn");
const formTitle = document.getElementById("form-title");
const formNote = document.getElementById("form-note");
const saveButton = document.getElementById("save-purchase-btn");

const purchaseName = document.getElementById("purchase-name");
const purchasePrice = document.getElementById("purchase-price");
const installmentCount = document.getElementById("installment-count");
const purchaseDate = document.getElementById("purchase-date");
const firstDueDate = document.getElementById("first-due-date");

const purchaseList = document.getElementById("purchase-list");

// ===== Data =====
const STORAGE_KEY = "splitit-purchases";

function loadPurchases() {
    try {
        const saved = localStorage.getItem(STORAGE_KEY);
        const parsed = saved ? JSON.parse(saved) : [];
        return Array.isArray(parsed) ? parsed : [];
    } catch (error) {
        return [];
    }
}

function savePurchases() {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(purchases));
    } catch (error) {
        console.error("Could not save purchases:", error);
    }
}

let purchases = loadPurchases();

// The id of the purchase being edited, or null when adding a new one
let editingId = null;

// ===== Helpers =====

// Add months to a YYYY-MM-DD date without overflowing short months
function addMonths(dateString, monthsToAdd) {
    const [year, month, day] = dateString.split("-").map(Number);

    const target = new Date(year, month - 1 + monthsToAdd, 1);
    const lastDay = new Date(
        target.getFullYear(), target.getMonth() + 1, 0
    ).getDate();

    return [
        target.getFullYear(),
        String(target.getMonth() + 1).padStart(2, "0"),
        String(Math.min(day, lastDay)).padStart(2, "0")
    ].join("-");
}

// Split a price into equal installments; rounding difference goes to the last one
function generateInstallments(price, count, startDate) {
    const installments = [];
    const totalHalalas = Math.round(price * 100);
    const regularAmount = Math.floor(totalHalalas / count);

    for (let i = 0; i < count; i++) {
        const amount = (i === count - 1)
            ? totalHalalas - regularAmount * (count - 1)
            : regularAmount;

        installments.push({
            id: i + 1,
            amount: amount / 100,
            dueDate: addMonths(startDate, i),
            paidDate: null
        });
    }

    return installments;
}

// Prevent user text from being treated as HTML
function escapeHTML(text) {
    const div = document.createElement("div");
    div.textContent = text;
    return div.innerHTML;
}

// Today's date as YYYY-MM-DD in local time
function getToday() {
    const now = new Date();
    return [
        now.getFullYear(),
        String(now.getMonth() + 1).padStart(2, "0"),
        String(now.getDate()).padStart(2, "0")
    ].join("-");
}

// Status is calculated, not stored, because "overdue" depends on today's date
function getStatus(installment) {
    if (installment.paidDate) return "paid";
    return installment.dueDate < getToday() ? "overdue" : "upcoming";
}

// Format an amount in halalas as "SAR 1,234.50"
function formatSAR(halalas) {
    return "SAR " + (halalas / 100).toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    });
}

// True if at least one installment of this purchase has been paid
function hasPaidInstallment(purchase) {
    return purchase.paymentSchedule.some(i => i.paidDate);
}

// ===== Form modes (add / edit) =====

// Put the form back into "add" mode with everything enabled
function resetFormMode() {
    editingId = null;
    purchaseForm.reset();

    purchasePrice.disabled = false;
    installmentCount.disabled = false;
    firstDueDate.disabled = false;

    formTitle.textContent = "Add a New Purchase";
    saveButton.textContent = "Save Purchase";
    formNote.hidden = true;
    formNote.textContent = "";
}

// Fill the form with an existing purchase and switch to "edit" mode
function startEdit(purchase) {
    resetFormMode();
    editingId = purchase.id;

    purchaseName.value = purchase.name;
    purchasePrice.value = purchase.price;
    installmentCount.value = purchase.paymentSchedule.length;
    purchaseDate.value = purchase.purchaseDate || "";
    firstDueDate.value = purchase.firstDueDate;

    formTitle.textContent = "Edit Purchase";
    saveButton.textContent = "Save Changes";

    // Price, count and first due date lock once any payment is recorded
    if (hasPaidInstallment(purchase)) {
        purchasePrice.disabled = true;
        installmentCount.disabled = true;
        firstDueDate.disabled = true;

        formNote.textContent =
            "Price, installments and first due date are locked because a payment has been recorded.";
        formNote.hidden = false;
    }

    purchaseForm.hidden = false;
    purchaseForm.scrollIntoView({ behavior: "smooth", block: "start" });
}

// Create a new purchase from the form values
function addPurchase() {
    const purchase = {
        id: Date.now(),
        name: purchaseName.value.trim(),
        price: Number(purchasePrice.value),
        purchaseDate: purchaseDate.value,
        firstDueDate: firstDueDate.value,
        paymentSchedule: generateInstallments(
            Number(purchasePrice.value),
            Number(installmentCount.value),
            firstDueDate.value
        )
    };

    purchases.push(purchase);
}

// Apply the form values to the purchase being edited
function saveEdit() {
    const purchase = purchases.find(p => p.id === editingId);
    if (!purchase) return;

    // Always editable
    purchase.name = purchaseName.value.trim();
    purchase.purchaseDate = purchaseDate.value;

    // Locked once a payment exists: nothing else can change
    if (hasPaidInstallment(purchase)) return;

    const newPrice = Number(purchasePrice.value);
    const newCount = Number(installmentCount.value);
    const newFirstDue = firstDueDate.value;

    const scheduleChanged =
        newPrice !== purchase.price ||
        newCount !== purchase.paymentSchedule.length ||
        newFirstDue !== purchase.firstDueDate;

    // Only rebuild the schedule if something that affects it changed
    if (scheduleChanged) {
        purchase.price = newPrice;
        purchase.firstDueDate = newFirstDue;
        purchase.paymentSchedule = generateInstallments(
            newPrice, newCount, newFirstDue
        );
    }
}

// ===== Dashboard =====
function updateDashboard() {
    const currentMonth = getToday().slice(0, 7); // e.g. "2026-12"

    // Work in halalas (whole numbers) to avoid floating-point drift
    let total = 0;
    let paid = 0;
    let dueThisMonth = 0;

    purchases.forEach(function (purchase) {
        purchase.paymentSchedule.forEach(function (inst) {
            const amount = Math.round(inst.amount * 100);

            total += amount;

            if (inst.paidDate) {
                paid += amount;
            } else if (inst.dueDate.startsWith(currentMonth)) {
                dueThisMonth += amount;
            }
        });
    });

    document.getElementById("total-purchases").textContent = formatSAR(total);
    document.getElementById("total-paid").textContent = formatSAR(paid);
    document.getElementById("remaining-balance").textContent = formatSAR(total - paid);
    document.getElementById("due-this-month").textContent = formatSAR(dueThisMonth);
}

// Fill the Overdue and Upcoming lists on the dashboard
function renderPaymentLists() {
    const overdue = [];
    const upcoming = [];

    purchases.forEach(function (purchase) {
        purchase.paymentSchedule.forEach(function (inst) {
            const status = getStatus(inst);
            if (status === "paid") return;

            const item = {
                name: purchase.name,
                number: inst.id,
                total: purchase.paymentSchedule.length,
                dueDate: inst.dueDate,
                amount: inst.amount
            };

            if (status === "overdue") {
                overdue.push(item);
            } else {
                upcoming.push(item);
            }
        });
    });

    // Soonest first (YYYY-MM-DD strings sort correctly as text)
    overdue.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    upcoming.sort((a, b) => a.dueDate.localeCompare(b.dueDate));

    fillPaymentList("overdue-list", overdue, "Nothing overdue.");
    fillPaymentList("upcoming-list", upcoming.slice(0, 5), "No upcoming payments.");
}

function fillPaymentList(listId, items, emptyMessage) {
    const list = document.getElementById(listId);

    if (items.length === 0) {
        list.innerHTML = `<li class="payment-empty">${emptyMessage}</li>`;
        return;
    }

    list.innerHTML = items.map(function (item) {
        return `
            <li class="payment-item">
                <div>
                    <strong>${escapeHTML(item.name)}</strong>
                    <span class="payment-meta">
                        Payment ${item.number} of ${item.total} · ${item.dueDate}
                    </span>
                </div>
                <span class="payment-amount">SAR ${item.amount.toFixed(2)}</span>
            </li>
        `;
    }).join("");
}

// ===== Rendering =====
function renderPurchases() {
    // Remember which cards are expanded before redrawing
    const openIds = new Set(
        Array.from(purchaseList.querySelectorAll("details[open]"))
            .map(d => d.dataset.id)
    );

    purchaseList.innerHTML = "";

    purchases.forEach(function (purchase) {
        const total = purchase.paymentSchedule.length;
        const paid = purchase.paymentSchedule.filter(i => i.paidDate).length;
        const progress = (paid / total) * 100;
        const monthly = purchase.paymentSchedule[0].amount;

        const rows = purchase.paymentSchedule.map(function (inst) {
            const status = getStatus(inst);

            const action = status === "paid"
                ? `<span class="paid-date">Paid on ${inst.paidDate}</span>`
                : `<button type="button" class="small-button mark-paid-btn"
                        data-purchase-id="${purchase.id}"
                        data-installment-id="${inst.id}">Mark as paid</button>`;

            return `
                <li class="installment-row">
                    <span>#${inst.id}</span>
                    <span>${inst.dueDate}</span>
                    <span>SAR ${inst.amount.toFixed(2)}</span>
                    <span class="status-badge status-${status}">${status}</span>
                    ${action}
                </li>
            `;
        }).join("");

        const purchaseCard = document.createElement("div");
        purchaseCard.classList.add("purchase-card");

        purchaseCard.innerHTML = `
            <div class="purchase-info">
                <h3>${escapeHTML(purchase.name)}</h3>
                <p>Purchased on: ${purchase.purchaseDate || "Not set"}</p>
                <p>First payment: ${purchase.firstDueDate}</p>
                <p>${total} installments</p>
            </div>

            <div class="purchase-amount">
                <h3>SAR ${purchase.price.toFixed(2)}</h3>
                <p>SAR ${monthly.toFixed(2)} per month</p>
            </div>

            <div class="purchase-progress">
                <div class="progress-label">
                    <span>Payment progress</span>
                    <span>${paid} of ${total} paid</span>
                </div>
                <div class="progress-bar">
                    <div class="progress-fill" style="width: ${progress}%"></div>
                </div>
            </div>

            <details class="installments" data-id="${purchase.id}"
                ${openIds.has(String(purchase.id)) ? "open" : ""}>
                <summary>View installments</summary>
                <ul class="installment-list">${rows}</ul>
            </details>

            <div class="purchase-actions">
                <button type="button" class="small-button secondary-button edit-purchase-btn"
                    data-purchase-id="${purchase.id}">Edit</button>
                <button type="button" class="small-button danger-button delete-purchase-btn"
                    data-purchase-id="${purchase.id}">Delete</button>
            </div>
        `;

        purchaseList.appendChild(purchaseCard);
    });

    updateDashboard();
    renderPaymentLists();
}

// ===== Event handlers =====

// Show the form in "add" mode
addPurchaseButton.addEventListener("click", function () {
    resetFormMode();
    purchaseDate.value = getToday();
    purchaseForm.hidden = false;
});

// Hide the form and leave edit mode
cancelFormButton.addEventListener("click", function () {
    resetFormMode();
    purchaseForm.hidden = true;
});

// Handle form submission (adds a new purchase or saves an edit)
purchaseForm.addEventListener("submit", function (event) {
    event.preventDefault();

    if (editingId !== null) {
        saveEdit();
    } else {
        addPurchase();
    }

    savePurchases();
    renderPurchases();

    resetFormMode();
    purchaseForm.hidden = true;
});

// Handle "Mark as paid" clicks
purchaseList.addEventListener("click", function (event) {
    const button = event.target.closest(".mark-paid-btn");
    if (!button) return;

    const purchase = purchases.find(
        p => p.id === Number(button.dataset.purchaseId)
    );
    if (!purchase) return;

    const installment = purchase.paymentSchedule.find(
        i => i.id === Number(button.dataset.installmentId)
    );
    if (!installment || installment.paidDate) return;

    installment.paidDate = getToday();
    savePurchases();
    renderPurchases();
});

// Handle "Edit" clicks
purchaseList.addEventListener("click", function (event) {
    const button = event.target.closest(".edit-purchase-btn");
    if (!button) return;

    const purchase = purchases.find(
        p => p.id === Number(button.dataset.purchaseId)
    );
    if (!purchase) return;

    startEdit(purchase);
});

// Handle "Delete" clicks
purchaseList.addEventListener("click", function (event) {
    const button = event.target.closest(".delete-purchase-btn");
    if (!button) return;

    const id = Number(button.dataset.purchaseId);
    const purchase = purchases.find(p => p.id === id);
    if (!purchase) return;

    if (!confirm(`Delete "${purchase.name}" and all its installments?`)) return;

    // If this purchase is open in the form, close the form too
    if (editingId === id) {
        resetFormMode();
        purchaseForm.hidden = true;
    }

    purchases = purchases.filter(p => p.id !== id);
    savePurchases();
    renderPurchases();
});

// ===== Start =====
renderPurchases();
