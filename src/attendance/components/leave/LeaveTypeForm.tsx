import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { colors } from "../../../constants/colors";
import { surfaces } from "../../../constants/surfaces";
import AppDialog from "../../../components/ui/AppDialog";
import PremiumButton from "../../../components/ui/PremiumButton";
import PremiumInput from "../../../components/ui/PremiumInput";
import { deleteLeaveType, saveLeaveType } from "../../api";
import { LeaveType } from "../../types";
import { Check, Chips, Field } from "./fields";

interface Props {
  /** Leave out to add a new one. */
  type?: LeaveType;
  onClose: () => void;
  onSaved: () => Promise<void>;
}

type Carry = "none" | "some" | "all";

export default function LeaveTypeForm({ type, onClose, onSaved }: Props) {
  const [name, setName] = useState(type?.name ?? "");
  const [isPaid, setIsPaid] = useState(type?.isPaid ?? true);
  const [credit, setCredit] = useState<"month" | "year">(type?.credit ?? "month");
  const [days, setDays] = useState(
    type ? String(Math.round((type.credit === "month" ? type.annualDays / 12 : type.annualDays) * 100) / 100) : ""
  );
  const [carryMonthly, setCarryMonthly] = useState(type?.carryMonthly ?? true);
  const [carry, setCarry] = useState<Carry>(type?.carryYearly === null ? "all" : type?.carryYearly ? "some" : "none");
  const [carryDays, setCarryDays] = useState(type?.carryYearly ? String(type.carryYearly) : "");
  const [saving, setSaving] = useState(false);
  const [dialog, setDialog] = useState<{ title: string; message: string; onConfirm?: () => void } | null>(null);

  const run = async (action: () => Promise<void>, errorTitle = "Could not save") => {
    setDialog(null);
    setSaving(true);
    try {
      await action();
      await onSaved();
      onClose();
    } catch (e) {
      setDialog({ title: errorTitle, message: e instanceof Error ? e.message : "Please try again." });
      setSaving(false);
    }
  };

  const save = () => {
    const amount = isPaid ? Number(days) : 0;
    const limit = Number(carryDays);
    if (!name.trim() || (isPaid && (!days.trim() || !(amount >= 0))) || (isPaid && carry === "some" && !(limit > 0))) {
      setDialog({ title: "Missing information", message: "Enter a name and the number of days." });
      return;
    }
    run(() =>
      saveLeaveType({
        id: type?.id,
        name: name.trim(),
        isPaid,
        credit,
        annualDays: credit === "month" ? amount * 12 : amount,
        carryMonthly,
        carryYearly: carry === "all" ? null : carry === "some" ? limit : 0,
      })
    );
  };

  return (
    <View style={styles.form}>
      <Field label="Name">
        <PremiumInput value={name} onChangeText={setName} placeholder="For example Casual leave" accessibilityLabel="Leave type name" />
      </Field>
      <Check label="Paid leave" value={isPaid} onChange={setIsPaid} />
      {isPaid ? (
        <>
          <Field
            label="Days given"
            hint={credit === "year" ? "Someone who starts partway through the year gets a share of these days." : undefined}
          >
            <PremiumInput
              value={days}
              onChangeText={setDays}
              placeholder={credit === "month" ? "For example 1" : "For example 12"}
              keyboardType="decimal-pad"
              accessibilityLabel="Days given"
            />
            <Chips
              options={[{ value: "month", label: "Every month" }, { value: "year", label: "Every year" }]}
              selected={[credit]}
              onPress={(v) => setCredit(v as "month" | "year")}
            />
          </Field>
          {credit === "month" ? (
            <Check label="Unused days move to the next month" value={carryMonthly} onChange={setCarryMonthly} />
          ) : null}
          {credit === "year" || carryMonthly ? (
            <Field label="Days that move to the next year">
              <Chips
                options={[{ value: "none", label: "None" }, { value: "some", label: "Up to a limit" }, { value: "all", label: "All" }]}
                selected={[carry]}
                onPress={(v) => setCarry(v as Carry)}
              />
              {carry === "some" ? (
                <PremiumInput
                  value={carryDays}
                  onChangeText={setCarryDays}
                  placeholder="For example 6"
                  keyboardType="decimal-pad"
                  accessibilityLabel="Most days that move to the next year"
                />
              ) : null}
            </Field>
          ) : null}
        </>
      ) : null}
      <View style={styles.actions}>
        <PremiumButton label="Save" accessibilityLabel="Save leave type" loading={saving} onPress={save} />
        <PremiumButton label="Cancel" variant="outline" onPress={onClose} />
        {type ? (
          <PremiumButton
            label="Remove"
            variant="danger"
            disabled={saving}
            onPress={() =>
              setDialog({
                title: `Remove ${type.name}?`,
                message: "This can't be undone.",
                onConfirm: () => run(() => deleteLeaveType(type.id), "Could not remove"),
              })
            }
          />
        ) : null}
      </View>
      <AppDialog
        visible={!!dialog}
        title={dialog?.title ?? ""}
        message={dialog?.message ?? ""}
        confirmText={dialog?.onConfirm ? "Remove" : undefined}
        confirmStyle="destructive"
        onConfirm={dialog?.onConfirm}
        onDismiss={() => setDialog(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: 14, padding: 14, borderRadius: 10, ...surfaces.pressed },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
});
