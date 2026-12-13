import * as playwright from "playwright";
import { XrmUiTest } from "../src";

describe("XrmUiTest CDP attachment", () => {
    const endpoint = "wss://browser.example.test/devtools/browser/id?token=placeholder";

    function mockAttachment() {
        const page = { close: jest.fn().mockResolvedValue(undefined) };
        const context = { newPage: jest.fn().mockResolvedValue(page), close: jest.fn() };
        const browser = {
            contexts: jest.fn().mockReturnValue([context]),
            isConnected: jest.fn().mockReturnValue(true),
            close: jest.fn().mockResolvedValue(undefined),
        };
        const connect = jest.spyOn(playwright.chromium, "connectOverCDP")
            .mockResolvedValue(browser as unknown as playwright.Browser);
        return { page, context, browser, connect };
    }

    afterEach(() => jest.restoreAllMocks());

    it("uses the default context and closes only its own tab before disconnecting", async () => {
        const { page, context, browser, connect } = mockAttachment();
        const test = new XrmUiTest();

        await expect(test.connectOverCDP(endpoint)).resolves.toEqual([browser, context, page]);
        expect(connect).toHaveBeenCalledWith(endpoint);
        expect(context.newPage).toHaveBeenCalledTimes(1);
        expect(test.page).toBe(page);

        await test.close();
        expect(page.close).toHaveBeenCalledTimes(1);
        expect(browser.close).toHaveBeenCalledTimes(1);
        expect(page.close.mock.invocationCallOrder[0]).toBeLessThan(browser.close.mock.invocationCallOrder[0]);
        expect(context.close).not.toHaveBeenCalled();
    });

    it("disconnects without closing the owner's context if creating a test tab fails", async () => {
        const { context, browser } = mockAttachment();
        const test = new XrmUiTest();
        context.newPage.mockRejectedValueOnce(new Error("could not open test tab"));

        await expect(test.connectOverCDP(endpoint)).rejects.toThrow("could not open test tab");
        expect(browser.close).toHaveBeenCalledTimes(1);
        expect(context.close).not.toHaveBeenCalled();
        expect(test.browser).toBeUndefined();
    });

    it("disconnects even if closing the test page fails", async () => {
        const { page, browser } = mockAttachment();
        const test = new XrmUiTest();
        await test.connectOverCDP(endpoint);
        page.close.mockRejectedValueOnce(new Error("could not close test tab"));

        await expect(test.close()).rejects.toThrow("could not close test tab");
        expect(browser.close).toHaveBeenCalledTimes(1);
    });

    it("keeps an existing attachment if the caller tries to replace it before closing", async () => {
        const { connect, page } = mockAttachment();
        const test = new XrmUiTest();

        await test.connectOverCDP(endpoint);
        await expect(test.connectOverCDP(endpoint)).rejects.toThrow("Close the current browser session");
        await expect(test.launch()).rejects.toThrow("Close the attached browser session");
        expect(test.page).toBe(page);
        expect(connect).toHaveBeenCalledTimes(1);
    });
});
