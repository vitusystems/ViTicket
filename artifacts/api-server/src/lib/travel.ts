import { pool } from "@workspace/db";
import type { TravelDetails } from "@workspace/api-zod";
import type { EventData } from "./ticketing";

type Route = TravelDetails & {
  slug: string;
  departure: string;
  price: number;
  capacity: number;
  description: string;
};

// Fictional schedules, operators and fares: no carrier integration or dispatch.
const routes: Route[] = [
  {
    slug: "kampala-gulu", kind: "Bus", origin: "Kampala", destination: "Gulu",
    pickup: "Demo City Terminal, Kampala", dropoff: "Demo Northern Terminal, Gulu",
    departure: "07:30", durationMinutes: 330, operator: "Northern Trails · Demo",
    price: 45000, capacity: 40, amenities: ["Assigned seat", "One luggage bag", "Rest stop"],
    itinerary: ["Check in 30 minutes before departure", "Scheduled rest stop near Karuma", "Arrive at the Gulu terminal"],
    description: "Head north on a scheduled coach journey through central Uganda. Select a seat and keep your departure details with your ticket. This is an example service, not a real carrier timetable.",
  },
  {
    slug: "kampala-mbarara", kind: "Bus", origin: "Kampala", destination: "Mbarara",
    pickup: "Demo Western Terminal, Kampala", dropoff: "Demo City Stop, Mbarara",
    departure: "09:00", durationMinutes: 270, operator: "Western Way · Demo",
    price: 35000, capacity: 40, amenities: ["Assigned seat", "One luggage bag", "Rest stop"],
    itinerary: ["Board 30 minutes early", "Travel via Masaka", "Arrive at the Mbarara city stop"],
    description: "A scheduled coach trip towards Uganda's western region, with assigned seating and one included luggage bag per passenger. This fictional timetable is provided for demo booking only.",
  },
  {
    slug: "kampala-jinja", kind: "Taxi", origin: "Kampala", destination: "Jinja",
    pickup: "Demo East Taxi Park, Kampala", dropoff: "Demo Main Street Stop, Jinja",
    departure: "10:00", durationMinutes: 150, operator: "Eastbound Shuttle · Demo",
    price: 18000, capacity: 14, amenities: ["Shared taxi", "Assigned seat", "Small bag included"],
    itinerary: ["Meet at the stated pickup point 20 minutes early", "Scheduled shared departure", "Drop off in Jinja"],
    description: "Book one or more seats in a scheduled shared taxi. Fares are per passenger, not for a private vehicle. No on-demand driver matching, home pickup or dispatch is provided in this demo.",
  },
  {
    slug: "entebbe-kampala", kind: "Taxi", origin: "Entebbe", destination: "Kampala",
    pickup: "Demo Town Shuttle Point, Entebbe", dropoff: "Demo Central Stop, Kampala",
    departure: "14:00", durationMinutes: 90, operator: "Lakeside Shuttle · Demo",
    price: 15000, capacity: 14, amenities: ["Shared taxi", "Assigned seat", "Small bag included"],
    itinerary: ["Meet in Entebbe town, not the airport", "Board 20 minutes early", "Drop off at the Kampala central stop"],
    description: "A scheduled shared town-to-town taxi. Reserve individual seats for your party. This is not a private airport transfer or an on-demand taxi service, and no real vehicle is dispatched.",
  },
  {
    slug: "jinja-nile-tour", kind: "Tour", origin: "Kampala", destination: "Jinja",
    pickup: "Demo Tour Meeting Point, Lugogo, Kampala", dropoff: "Same meeting point in Kampala",
    departure: "06:30", durationMinutes: 660, operator: "Nile Day Adventures · Demo",
    price: 180000, capacity: 16, amenities: ["Return group transport", "Guide", "Lunch", "Source of the Nile visit"],
    itinerary: ["06:00 Meet and check in at Lugogo", "06:30 Depart for Jinja", "Morning guided Source of the Nile visit", "Lunch and free time by the river", "17:30 Estimated return to Kampala"],
    description: "Spend a day exploring Jinja with a guided group and return transport from Kampala. Lunch and the described visit are included in this fictional example package. Optional activities and personal purchases are excluded.",
  },
  {
    slug: "lake-mburo-tour", kind: "Tour", origin: "Kampala", destination: "Lake Mburo",
    pickup: "Demo Tour Meeting Point, Bugolobi, Kampala", dropoff: "Same meeting point in Kampala",
    departure: "05:30", durationMinutes: 840, operator: "Savannah Escape · Demo",
    price: 320000, capacity: 16, amenities: ["Return group transport", "Guide", "Lunch", "Park entry", "Game drive"],
    itinerary: ["05:00 Meet and check in at Bugolobi", "05:30 Depart for Lake Mburo", "Guided game drive", "Lunch and a guided nature stop", "19:30 Estimated return to Kampala"],
    description: "An example full-day group itinerary to Lake Mburo with park entry, a guided game drive and lunch. Wildlife sightings are never guaranteed. This demo package is not connected to an actual tour operator.",
  },
];

export function ugandaDay(iso: string) {
  return new Date(Date.parse(iso) + 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export async function seedTravel() {
  const today = ugandaDay(new Date().toISOString());
  for (let offset = 0; offset < 14; offset++) {
    const day = new Date(Date.parse(`${today}T00:00:00Z`) + offset * 86400000).toISOString().slice(0, 10);
    for (const route of routes) {
      const { slug, departure, price, capacity, description, ...travel } = route;
      const startsAt = `${day}T${departure}:00+03:00`;
      const event: EventData = {
        id: `travel-${slug}-${day}`,
        title: route.kind === "Tour"
          ? `${route.destination} ${slug === "lake-mburo-tour" ? "Safari" : "Nile Escape"} · Day Tour`
          : `${route.origin} → ${route.destination}`,
        category: route.kind, city: route.origin, venue: route.pickup, startsAt,
        price, vipPrice: price, capacity, seated: route.kind !== "Tour",
        image: `/images/travel-${route.kind.toLowerCase()}.webp`,
        featured: false, organizer: route.operator, description, travel,
      };
      await pool.query(
        "INSERT INTO viticket_events(id,owner,data) VALUES($1,NULL,$2) ON CONFLICT(id) DO NOTHING",
        [event.id, JSON.stringify(event)],
      );
    }
  }
}
