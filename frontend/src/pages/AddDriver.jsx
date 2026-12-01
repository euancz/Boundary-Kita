import { useParams } from "react-router-dom";
import PageLayout from "../components/PageLayout";
import RecordsFeedback from "../components/RecordsFeedback";
import DriverForm from "../components/DriverForm";
import { useResource } from "../hooks";

export default function AddDriver() {
  const { id } = useParams();
  const units = useResource("jeepneys/");
  const driver = useResource(id ? "drivers/" + id + "/" : null);
  const resources = id ? [units, driver] : [units];

  return (
    <PageLayout title={id ? "Edit Driver" : "Add Driver"}>
      <RecordsFeedback resources={resources} layout="form" />
      {resources.every((resource) => resource.data) && (
        <DriverForm key={id} driver={driver.data} units={units.data} />
      )}
    </PageLayout>
  );
}
