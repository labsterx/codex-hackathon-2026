import { expect, test } from "@playwright/test";

test("operator commands update the audience display", async ({ browser }) => {
  const context = await browser.newContext();
  const control = await context.newPage();
  const display = await context.newPage();

  await control.goto("/control");
  await display.goto("/display");

  await control.getByRole("textbox", { name: "Command" }).fill("show a 3-step roadmap for onboarding");
  await control.getByRole("button", { name: "Send" }).click();

  await expect(display.getByTestId("stage")).toContainText("Onboarding");
  await expect(display.getByTestId("stage")).toContainText("Now");
  await expect(display.getByTestId("stage")).toContainText("Later");

  await control.getByRole("textbox", { name: "Command" }).fill("highlight step 2");
  await control.getByRole("button", { name: "Send" }).click();
  await expect(control.getByRole("status")).toContainText("Highlighted item 2.");

  await control.getByRole("textbox", { name: "Command" }).fill("add a step about training because the team needs practice");
  await control.getByRole("button", { name: "Send" }).click();
  await expect(display.getByTestId("stage")).toContainText("Training");

  await control.getByRole("textbox", { name: "Command" }).fill("rename the second step to Pilot");
  await control.getByRole("button", { name: "Send" }).click();
  await expect(display.getByTestId("stage")).toContainText("Pilot");

  await control.getByLabel("Undo").click();
  await expect(control.getByRole("status")).toContainText("Restored the previous visual.");
});
