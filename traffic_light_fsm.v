// =============================================================================
// PROJECT 6: Traffic Light Controller (Three-State FSM)
// Description: Synchronous Moore Finite-State Machine cycling
//              GREEN (2'b00) -> YELLOW (2'b01) -> RED (2'b10) -> GREEN
//              on every rising edge of clk, with active-high synchronous reset.
// =============================================================================
module traffic_light_fsm (
    input  wire clk,
    input  wire reset,
    output reg  red,
    output reg  yellow,
    output reg  green
);

    // State encoding using localparam constants
    localparam GREEN  = 2'b00,
               YELLOW = 2'b01,
               RED    = 2'b10;

    reg [1:0] current_state, next_state;

    // 1. Sequential State Register (D Flip-Flops)
    always @(posedge clk) begin
        if (reset)
            current_state <= GREEN;
        else
            current_state <= next_state;
    end

    // 2. Combinational Next-State & Output Logic
    always @(*) begin
        // Default all outputs to 0 first to prevent unintended latches
        red    = 1'b0;
        yellow = 1'b0;
        green  = 1'b0;

        case (current_state)
            GREEN: begin
                green      = 1'b1;
                next_state = YELLOW;
            end
            YELLOW: begin
                yellow     = 1'b1;
                next_state = RED;
            end
            RED: begin
                red        = 1'b1;
                next_state = GREEN;
            end
            default: begin
                green      = 1'b1;
                next_state = GREEN;
            end
        endcase
    end

endmodule