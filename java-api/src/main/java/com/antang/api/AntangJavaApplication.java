package com.antang.api;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.scheduling.annotation.EnableScheduling;

@SpringBootApplication
@EnableScheduling
public class AntangJavaApplication {
    public static void main(String[] args) {
        SpringApplication.run(AntangJavaApplication.class, args);
    }
}
