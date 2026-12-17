import Dashboard from "../components/dashboard/Dashboard";
import { dataset, shift } from "../lib/data";
import { report } from "../lib/insights";

export default function Home() {
  return <Dashboard initial={report(shift(dataset.last, -6), dataset.last)} />;
}
