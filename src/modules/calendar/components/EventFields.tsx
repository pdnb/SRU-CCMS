import { toOptions, type Option } from "@/components/common/field-utils";
import { CheckField, SelectField, TextAreaField, TextField } from "@/components/common/fields";
import styles from "@/components/common/records.module.css";
import { CATEGORY_LABELS, VISIBILITY_LABELS } from "@/modules/calendar/labels";
import type { CalendarCategory, CalendarVisibility } from "@/generated/prisma/enums";
import { bangkokInputValue } from "@/modules/service-shared/present";

export interface EventValues {
  title: string;
  description: string | null;
  category: CalendarCategory;
  visibility: CalendarVisibility;
  departmentId: string | null;
  startsAt: Date;
  endsAt: Date;
  allDay: boolean;
  location: string | null;
}

export function EventFields({
  departments,
  organizationWide,
  values,
}: {
  departments: Option[];
  /** Only organisation-wide managers may publish to everyone. */
  organizationWide: boolean;
  values?: EventValues;
}) {
  // An all-day event is stored up to the following midnight; show its last day.
  const endsAt =
    values && values.allDay ? new Date(values.endsAt.getTime() - 60_000) : values?.endsAt;
  const visibilities = toOptions(VISIBILITY_LABELS).filter(
    (option) => organizationWide || option.value !== "ORGANIZATION",
  );

  return (
    <>
      <TextField
        id="event-title"
        name="title"
        label="ชื่อกิจกรรม"
        required
        maxLength={200}
        defaultValue={values?.title}
      />
      <div className={styles.grid}>
        <SelectField
          id="event-category"
          name="category"
          label="หมวด"
          required
          options={toOptions(CATEGORY_LABELS)}
          defaultValue={values?.category ?? "MEETING"}
        />
        <SelectField
          id="event-visibility"
          name="visibility"
          label="ผู้เห็นกิจกรรม"
          required
          options={visibilities}
          defaultValue={values?.visibility ?? visibilities[0]?.value}
        />
        <SelectField
          id="event-department"
          name="departmentId"
          label="หน่วยงาน"
          hint="ใช้เมื่อเลือกเฉพาะหน่วยงาน"
          emptyLabel="— เลือกหน่วยงาน —"
          options={departments}
          defaultValue={values?.departmentId ?? ""}
        />
        <TextField
          id="event-location"
          name="location"
          label="สถานที่"
          maxLength={200}
          defaultValue={values?.location ?? ""}
        />
        <TextField
          id="event-startsAt"
          name="startsAt"
          label="เริ่ม"
          type="datetime-local"
          required
          defaultValue={values ? bangkokInputValue(values.startsAt) : undefined}
        />
        <TextField
          id="event-endsAt"
          name="endsAt"
          label="สิ้นสุด"
          type="datetime-local"
          required
          defaultValue={endsAt ? bangkokInputValue(endsAt) : undefined}
        />
      </div>
      <CheckField name="allDay" label="ทั้งวัน (ใช้เฉพาะวันที่)" defaultChecked={values?.allDay} />
      <TextAreaField
        id="event-description"
        name="description"
        label="รายละเอียด"
        maxLength={2000}
        defaultValue={values?.description ?? ""}
      />
    </>
  );
}
