import { useMemo, useState } from "react";
import { Text, View } from "react-native";
import { IconTile, Pill, Screen, Segmented, SectionTitle } from "../../components/ui";
import { endOfDay, formatClock, formatLongDate, formatMoney, startOfDay } from "../../home/formatters";
import { useLanguage } from "../../i18n/LanguageContext";
import { openLink } from "../../openLink";
import { combine, listPath, useQuery } from "../useQuery";
import {
  CallButton,
  ListCard,
  ListItem,
  QueryState,
  SoftAvatar,
  StatGrid,
  StatTile,
  personName,
} from "../ui";
import { space, type, useStyles } from "../../theme";

// Present, late and excused count as "came"; absent is a miss.
const CAME = new Set(["present", "late", "excused"]);
const METHOD_KEYS = { cash: "ownMethodCash", card: "ownMethodCard", bank_transfer: "ownMethodBank" };
const METHOD_NAMES = { click: "Click", payme: "Payme" };

function dayRange(daysBack) {
  const day = new Date();
  day.setDate(day.getDate() - daysBack);
  return { from: startOfDay(day), to: endOfDay(day) };
}

function telOf(phone) {
  return phone ? `tel:+${String(phone).replace(/\D/g, "")}` : "";
}

// End of the day in one screen: money taken, attendance, and lessons a
// teacher has not marked yet, with a call button to fix it right away.
export default function OwnerDayScreen({ navigation }) {
  const styles = useStyles(makeStyles);
  const { t, language } = useLanguage();
  const [daysBack, setDaysBack] = useState(0);
  const range = useMemo(() => dayRange(daysBack), [daysBack]);

  const lessons = useQuery(
    listPath("/lessons", {
      starts_at_from: range.from.toISOString(),
      starts_at_to: range.to.toISOString(),
      ordering: "starts_at",
    }),
    { list: true },
  );
  // Marks of every lesson of the day in one request (?lesson__in=id,id,…).
  const lessonIds = (lessons.data || []).map((lesson) => lesson.id).join(",");
  const marks = useQuery(lessonIds ? listPath("/attendance", { lesson__in: lessonIds, page_size: "500" }) : null, {
    list: true,
  });
  const enrollments = useQuery(listPath("/enrollments", { status: "active", page_size: "500" }), { list: true });
  const payments = useQuery(listPath("/payments", { ordering: "-paid_at" }), { list: true });
  const invoices = useQuery(listPath("/invoices"), { list: true });
  const students = useQuery(listPath("/students"), { list: true });
  const staff = useQuery(listPath("/staff"), { list: true });
  // A day without lessons has no marks to wait for.
  const marksReady = lessonIds ? [marks] : [];
  const attendanceQuery = combine(lessons, enrollments, ...marksReady);
  const all = combine(lessons, enrollments, payments, invoices, students, staff, ...marksReady);

  const now = new Date();
  const studentById = new Map((students.data || []).map((s) => [String(s.id), s]));
  const teacherById = new Map((staff.data || []).map((m) => [String(m.id), m]));
  const invoiceById = new Map((invoices.data || []).map((inv) => [String(inv.id), inv]));
  const expected = new Map();
  (enrollments.data || []).forEach((e) => expected.set(String(e.group), (expected.get(String(e.group)) || 0) + 1));
  const markList = lessonIds ? marks.data || [] : [];
  const marksByLesson = new Map();
  markList.forEach((m) => {
    const list = marksByLesson.get(String(m.lesson)) || [];
    list.push(m);
    marksByLesson.set(String(m.lesson), list);
  });

  const dayLessons = (lessons.data || []).filter((l) => l.status !== "cancelled");
  const finished = dayLessons.filter((l) => new Date(l.ends_at) <= now);
  const unmarked = finished
    .map((lesson) => ({
      lesson,
      total: expected.get(String(lesson.group)) || 0,
      marked: (marksByLesson.get(String(lesson.id)) || []).length,
    }))
    .filter((row) => row.total > 0 && row.marked < row.total);
  const came = markList.filter((m) => CAME.has(m.status)).length;
  const absent = markList.filter((m) => m.status === "absent");
  const rate = markList.length ? Math.round((came / markList.length) * 100) : null;

  const dayPayments = (payments.data || []).filter((p) => {
    const at = p.paid_at ? new Date(p.paid_at) : null;
    return p.status === "succeeded" && at && at >= range.from && at <= range.to;
  });
  const received = dayPayments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
  const currency = (invoices.data || [])[0]?.currency || "UZS";
  const money = (value) => formatMoney(value, currency, language);
  const methodLabel = (value) => (METHOD_KEYS[value] ? t(METHOD_KEYS[value]) : METHOD_NAMES[value] || value);

  return (
    <Screen title={t("ownDayTitle")} onBack={navigation.goBack} refreshing={all.refreshing} onRefresh={all.refresh}>
      <Segmented
        value={daysBack}
        onChange={setDaysBack}
        options={[
          { value: 0, label: t("ownToday") },
          { value: 1, label: t("ownYesterday") },
        ]}
      />
      <Text style={styles.date}>{formatLongDate(range.from, language)}</Text>

      <QueryState query={combine(payments, attendanceQuery)} skeletons={2} height={132}>
        <StatGrid>
          <StatTile
            icon="cash-outline"
            tone="teal"
            label={t("ownReceived")}
            value={received}
            format={money}
            hint={t("ownPaymentsCount", { count: dayPayments.length })}
          />
          <StatTile
            icon="checkmark-done-outline"
            tone="blue"
            label={t("ownAttendanceRate")}
            value={rate == null ? "—" : `${rate}%`}
            hint={markList.length ? t("ownAbsencesCount", { count: absent.length }) : t("ownNoMarksYet")}
            hintTone={absent.length ? "red" : undefined}
          />
        </StatGrid>
      </QueryState>

      <SectionTitle title={t("ownUnmarkedTitle")} />
      <QueryState query={combine(attendanceQuery, staff)} skeletons={1}>
        {unmarked.length ? (
          <ListCard caption={t("ownUnmarkedHint")}>
            {unmarked.map(({ lesson, total, marked }, index) => {
              const teacher = teacherById.get(String(lesson.teacher));
              const phone = teacher?.user?.phone;
              const name = lesson.teacher_name || personName(teacher?.user);
              return (
                <ListItem
                  key={lesson.id}
                  leading={<SoftAvatar name={name} tone="gray" />}
                  title={`${formatClock(new Date(lesson.starts_at))} · ${lesson.group_name || t("lessonFallback")}`}
                  subtitle={name}
                  meta={<Pill label={t("ownMarkedOf", { marked, total })} tone="red" />}
                  trailing={
                    phone ? (
                      <CallButton label={`${t("ownCallTeacher")} ${name}`} onPress={() => openLink(telOf(phone))} />
                    ) : null
                  }
                  last={index === unmarked.length - 1}
                />
              );
            })}
          </ListCard>
        ) : (
          <ListCard>
            <ListItem
              leading={<IconTile icon="checkmark-done-outline" tone="teal" size={44} />}
              title={finished.length ? t("ownAllMarked") : t("ownNoFinishedLessons")}
              subtitle={t("ownLessonsCount", { count: dayLessons.length })}
              last
            />
          </ListCard>
        )}
      </QueryState>

      <SectionTitle title={t("ownPaymentsToday")} />
      <QueryState
        query={combine(payments, invoices, students)}
        skeletons={2}
        empty={!dayPayments.length}
        emptyIcon="cash-outline"
        emptyTitle={t("ownNoPaymentsDay")}
      >
        <ListCard>
          {dayPayments.map((payment, index) => {
            const invoice = invoiceById.get(String(payment.invoice));
            const student = invoice ? studentById.get(String(invoice.student)) : null;
            return (
              <ListItem
                key={payment.id}
                leading={<SoftAvatar name={student?.full_name} tone="teal" />}
                title={student?.full_name || t("ownStudent")}
                subtitle={[methodLabel(payment.method), formatClock(new Date(payment.paid_at))].join(" · ")}
                trailing={<Text style={styles.amount}>{money(payment.amount)}</Text>}
                last={index === dayPayments.length - 1}
              />
            );
          })}
        </ListCard>
      </QueryState>

      <SectionTitle title={t("ownAbsentTitle")} />
      <QueryState
        query={combine(attendanceQuery, students)}
        skeletons={1}
        empty={!absent.length}
        emptyIcon="happy-outline"
        emptyTitle={markList.length ? t("ownNoAbsent") : t("ownNoMarksYet")}
      >
        <ListCard>
          {absent.map((mark, index) => {
            const student = studentById.get(String(mark.student));
            const lesson = (lessons.data || []).find((l) => String(l.id) === String(mark.lesson));
            return (
              <ListItem
                key={mark.id}
                leading={<SoftAvatar name={student?.full_name} tone="gray" />}
                title={student?.full_name || t("ownStudent")}
                subtitle={[lesson?.group_name, lesson ? formatClock(new Date(lesson.starts_at)) : null, mark.comment]
                  .filter(Boolean)
                  .join(" · ")}
                trailing={
                  student?.phone ? (
                    <CallButton label={`${t("ownCall")} ${student.full_name}`} onPress={() => openLink(telOf(student.phone))} />
                  ) : null
                }
                last={index === absent.length - 1}
              />
            );
          })}
        </ListCard>
      </QueryState>
      <View style={styles.bottom} />
    </Screen>
  );
}

const makeStyles = (c) => ({
  date: { ...type.bodySmall, color: c.textSecondary, marginTop: -space[2] },
  amount: { ...type.body, fontFamily: "Inter_700Bold", color: c.teal },
  bottom: { height: space[2] },
});
