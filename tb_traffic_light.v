`timescale 1ns / 1ps

module tb_traffic_light;

    reg  clk;
    reg  reset;
    wire red;
    wire yellow;
    wire green;

    // Instantiate Unit Under Test (UUT)
    traffic_light_fsm uut (
        .clk    (clk),
        .reset  (reset),
        .red    (red),
        .yellow (yellow),
        .green  (green)
    );

    // 10ns clock period (rising edge every 10ns)
    always #5 clk = ~clk;

    initial begin
        $dumpfile("traffic_light_fsm.vcd");
        $dumpvars(0, tb_traffic_light);
        $monitor("t=%0t ns | clk=%b reset=%b | state=%b | RED=%b YELLOW=%b GREEN=%b",
                 $time, clk, reset, uut.current_state, red, yellow, green);

        // Initialize inputs and assert active-high reset
        clk   = 1'b0;
        reset = 1'b1;

        // Release reset after rising clock edge -> controller starts in GREEN
        #12 reset = 1'b0;

        // Run through two complete GREEN -> YELLOW -> RED -> GREEN cycles
        #60 $finish;
    end

endmodule