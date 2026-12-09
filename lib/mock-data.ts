import { format, subDays, addDays } from "date-fns"

export const MOCKED_PASSWORDS = [
    {
        id: "mock-p1",
        title: "Sample Streaming Account",
        category: "Logins",
        vault_category: "Social",
        is_favorite: true,
        item_metadata: {
            username: "alex.morgan@example.com",
            password: "••••••••••••",
            url: "https://example.com",
            notes: "Sample family streaming login (demo data)."
        }
    },
    {
        id: "mock-p2",
        title: "Sample Rewards Card",
        category: "Payment Cards",
        vault_category: "Financial",
        is_favorite: true,
        item_metadata: {
            cardholder_name: "Alex Morgan",
            card_number: "•••• •••• •••• 0100",
            expiry_date: "08/29",
            cvv: "•••",
            issuer: "Example Credit Union"
        }
    },
    {
        id: "mock-p3",
        title: "Sample Home Address",
        category: "Addresses",
        vault_category: "Personal",
        item_metadata: {
            address_line_1: "742 Maple Street",
            city: "Springfield",
            state: "IL",
            zip_code: "62704",
            country: "USA"
        }
    }
]

export const MOCKED_HEALTH = [
    {
        id: "mock-h1",
        title: "Annual Wellness Exam",
        category: "Health Records",
        health_category: "General",
        item_metadata: {
            provider: "Dr. Alex Morgan",
            date: format(subDays(new Date(), 14), "yyyy-MM-dd"),
            results: "Routine checkup within normal range (sample demo record).",
            follow_up: "Routine follow-up in 12 months."
        }
    },
    {
        id: "mock-h2",
        title: "Daily Vitamin D3",
        category: "Medications",
        health_category: "Daily",
        item_metadata: {
            dosage: "1000 IU",
            frequency: "Daily - Morning",
            purpose: "General wellness supplement (demo)",
            started: format(subDays(new Date(), 90), "yyyy-MM-dd")
        }
    },
    {
        id: "mock-h3",
        title: "Blood Pressure",
        category: "Vitals",
        health_category: "Daily",
        item_metadata: {
            value: "118/76",
            unit: "mmHg",
            date: format(subDays(new Date(), 3), "yyyy-MM-dd"),
            notes: "Morning rest reading (demo)."
        }
    },
    {
        id: "mock-h3-alt",
        title: "Blood Pressure",
        category: "Vitals",
        health_category: "Daily",
        item_metadata: {
            value: "116/74",
            unit: "mmHg",
            date: format(subDays(new Date(), 2), "yyyy-MM-dd"),
            notes: "Stable (demo)."
        }
    },
    {
        id: "mock-h3-2",
        title: "Blood Pressure",
        category: "Vitals",
        health_category: "Daily",
        item_metadata: {
            value: "120/78",
            unit: "mmHg",
            date: format(subDays(new Date(), 1), "yyyy-MM-dd"),
            notes: "Evening reading (demo)."
        }
    },
    {
        id: "mock-h3-3",
        title: "Blood Pressure",
        category: "Vitals",
        health_category: "Daily",
        item_metadata: {
            value: "117/75",
            unit: "mmHg",
            date: format(new Date(), "yyyy-MM-dd"),
            notes: "Normal (demo)."
        }
    },
    {
        id: "mock-h-weight",
        title: "Weight",
        category: "Vitals",
        item_metadata: {
            value: "172.4",
            unit: "lbs",
            date: format(subDays(new Date(), 5), "yyyy-MM-dd")
        }
    },
    {
        id: "mock-h-weight-2",
        title: "Weight",
        category: "Vitals",
        item_metadata: {
            value: "171.8",
            unit: "lbs",
            date: format(subDays(new Date(), 2), "yyyy-MM-dd")
        }
    },
    {
        id: "mock-h-weight-3",
        title: "Weight",
        category: "Vitals",
        item_metadata: {
            value: "171.5",
            unit: "lbs",
            date: format(new Date(), "yyyy-MM-dd")
        }
    },
    {
        id: "mock-h-temp",
        title: "Temperature",
        category: "Vitals",
        item_metadata: {
            value: "98.6",
            unit: "°F",
            date: format(new Date(), "yyyy-MM-dd")
        }
    },
    {
        id: "mock-h4",
        type: "health-checkin",
        title: "Daily Check-in: 😊",
        category: "Health Diary",
        item_metadata: {
            date: format(subDays(new Date(), 1), "yyyy-MM-dd'T'HH:mm:ss.SSSxxx"),
            mood: "😊",
            energy: 8,
            capacity: "High",
            notes: "Feeling rested after a good night of sleep (demo).",
            is_diary: true
        }
    },
    {
        id: "mock-h5",
        type: "health-record",
        title: "Routine Checkup Visit",
        category: "Health Records",
        item_metadata: {
            is_health_record: true,
            type: "Appointment",
            date: format(addDays(new Date(), 5), "yyyy-MM-dd'T'10:00:00"),
            doctor: "Dr. Jordan Ellis",
            location: "Oakview Community Clinic",
            phone: "555-0142",
            specialty: "Family Medicine",
            notes: "Sample upcoming checkup (demo data)."
        }
    }
]

export const MOCKED_SUBSCRIPTIONS = [
    {
        id: "mock-s1",
        title: "Sample Music Stream",
        type: "subscription",
        category: "Subscriptions",
        item_metadata: {
            cost: "10.99",
            billing_cycle: "Monthly",
            renewal_date: format(addDays(new Date(), 15), "yyyy-MM-dd"),
            sub_category: "Music",
            status: "Active",
            auto_renew: true,
            color: "#1DB954"
        }
    },
    {
        id: "mock-s2",
        title: "Sample Cloud Suite",
        type: "subscription",
        category: "Subscriptions",
        item_metadata: {
            cost: "19.99",
            billing_cycle: "Monthly",
            renewal_date: format(addDays(new Date(), 7), "yyyy-MM-dd"),
            sub_category: "Software",
            status: "Active",
            auto_renew: true,
            color: "#3B82F6"
        }
    }
]

export const MOCKED_GOALS = [
    {
        id: "mock-g1",
        title: "Complete 10K Running Plan",
        category: "Goals",
        item_metadata: {
            is_goal: true,
            target_date: format(addDays(new Date(), 60), "yyyy-MM-dd"),
            progress: 45,
            priority: "high",
            notes: "Building steady weekly mileage (demo).",
            checkpoints: [
                { id: "cp1", title: "3K Baseline", completed: true },
                { id: "cp2", title: "5K Milestone", completed: true },
                { id: "cp3", title: "10K Finish", completed: false }
            ]
        }
    },
    {
        id: "mock-g2",
        title: "Morning Mindfulness Habit",
        category: "Goals",
        item_metadata: {
            is_goal: true,
            streak: 12,
            best_streak: 30,
            frequency: "daily",
            progress: 85,
            notes: "10 minutes of focused breathing each morning (demo)."
        }
    }
]

export const MOCKED_TASKS = [
    {
        id: "mock-t1",
        title: "Review Monthly Budget",
        category: "Tasks",
        item_metadata: {
            status: "todo",
            priority: "high",
            due_date: format(addDays(new Date(), 1), "yyyy-MM-dd"),
            tags: ["Finance", "Planning"]
        }
    },
    {
        id: "mock-t2",
        title: "Schedule Annual Car Inspection",
        category: "Tasks",
        item_metadata: {
            status: "in-progress",
            priority: "medium",
            due_date: format(addDays(new Date(), 3), "yyyy-MM-dd"),
            tags: ["Errands", "Auto"]
        }
    },
    {
        id: "mock-t3",
        title: "Back Up Family Photos",
        category: "Tasks",
        item_metadata: {
            status: "completed",
            priority: "low",
            due_date: format(subDays(new Date(), 1), "yyyy-MM-dd"),
            tags: ["Digital", "Backup"]
        }
    }
]

export const MOCKED_BUDGET = [
    {
        id: "mock-b1",
        title: "Monthly Groceries",
        category: "Budget",
        item_metadata: { amount: 600, spent: 420, type: "expense" }
    },
    {
        id: "mock-b2",
        title: "Utilities & Internet",
        category: "Budget",
        item_metadata: { amount: 250, spent: 215, type: "expense" }
    }
]
